import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { choose, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// A card a spell ended comes back when the casting is taken back (docs/rulebook.md R124). Sarah has a Poisoned card.
// In a fight Sam casts Lesser Restoration at her from the screen: the card goes and a spell slot is spent. "Take it
// back" gives the slot back and the card with it, and cast again it goes again. Outside a fight the same with Undo on
// the story's page, and "Put it back" ends the card once more. At a desk and on a phone.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
/** The rule book's lines on the screen. */
const lines = (page: Page) => screen(page).locator(".book-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });
const POISONED = { name: "Poisoned", rank: "body", must: "", cant: "Do anything that takes effort as well as they usually would", endsWhen: "The poison runs its course or is cured", changes: "", cause: "", target: "", how: "", strength: 2, seen: "open" };

const LR = "Lesser Restoration";

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const diceOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
const castsOf = (state: PlayState, who: number, name: string): DiceRoll[] => diceOf(state).filter((d) => d.cast?.personId === who && d.cast.spell === name);
const slotsOf = (state: PlayState, who: number): number[] => state.rulebook!.casting!.find((c) => c.personId === who)!.slots.map((s) => s.left);
/** The cards a screen may see on somebody, by name. */
const cardsOf = async (request: APIRequestContext, at: At, who: number): Promise<string[]> =>
  (await json<{ conditions: { personId: number; name: string }[] }>(await request.get(`/api/worlds/${at.worldId}/conditions`))).conditions.filter((c) => c.personId === who).map((c) => c.name);

/** A story with Sarah and Walter Brask in its scene, a Poisoned card on Sarah, and its page open. */
async function home(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "Something she ate",
        playerId: id("Sam Calloway"),
        scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Sarah"), id("Walter Brask")],
        opening: "Sam gets home from a late shift.",
      },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("wis", [LR]) },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await json(await request.post(`/api/worlds/${at.worldId}/people/${at.sarah}/conditions`, { data: { ...POISONED, storyId: at.storyId } }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  return at;
}

/** A fight begun in it, on Sam's turn, with the fight's screen open. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const at = await home(page, request);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, {
      data: {
        do: "start",
        fighters: [
          { personId: at.sam, side: "with", surprised: false },
          { personId: at.sarah, side: "with", surprised: false },
          { personId: at.walter, side: "against", surprised: false },
        ],
      },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Poisoned"]);
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** Cast, taken back, and cast again, pressed with a mouse or a thumb. `looked` is asked once the card is back. */
async function backAndForth(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");
  const castIt = async (): Promise<void> => {
    await press(button(page, "Cast"));
    await press(spell(page, LR));
    await press(card(page, "Sarah"));
    await press(button(page, `Cast ${LR}`));
  };

  // Cast, the card goes and a level 2 spell slot with it.
  await castIt();
  await expect(lines(page).filter({ hasText: LR }).last()).toContainText("Sarah: no longer Poisoned.", { timeout: 15_000 });
  const cured = await stateOf(request, at);
  const made = castsOf(cured, at.sam, LR);
  expect(made).toHaveLength(1);
  expect(made[0]!.cast!.own).toEqual(["The Poisoned card is taken off Sarah."]);
  expect(made[0]!.cards).toHaveLength(1);
  expect(slotsOf(cured, at.sam)).toEqual([4, 2, 2]);
  expect(await cardsOf(request, at, at.sarah)).toEqual([]);

  // Taken back, the slot is unspent and she is Poisoned as she was: the cure is not kept for nothing.
  await press(button(page, "Take it back"));
  await expect(lines(page).filter({ hasText: LR })).toHaveCount(0, { timeout: 15_000 });
  const back = await stateOf(request, at);
  expect(castsOf(back, at.sam, LR)).toEqual([]);
  expect(slotsOf(back, at.sam)).toEqual([4, 3, 2]);
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Poisoned"]);
  await looked();

  // Cast again, it ends the card again.
  await castIt();
  await expect(lines(page).filter({ hasText: LR }).last()).toContainText("Sarah: no longer Poisoned.", { timeout: 15_000 });
  const again = await stateOf(request, at);
  expect(castsOf(again, at.sam, LR)).toHaveLength(1);
  expect(slotsOf(again, at.sam)).toEqual([4, 2, 2]);
  expect(await cardsOf(request, at, at.sarah)).toEqual([]);
}

test("in a fight, \"Take it back\" after Lesser Restoration gives the spell slot back and the Poisoned card with it", async ({ page, request }) => {
  const at = await begin(page, request);
  await backAndForth(page, request, at, (x) => x.click());
});

test("outside a fight Undo brings the card back, and \"Put it back\" ends it again", async ({ page, request }) => {
  const at = await home(page, request);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  await choose(form, "Which spell", LR);
  await form.getByRole("group", { name: "Cast at" }).getByLabel("Sarah").check();
  await form.getByRole("button", { name: "Cast it" }).click();
  await expect(page.locator("[data-cast]").last()).toContainText("Sarah: no longer Poisoned.", { timeout: 15_000 });
  expect(slotsOf(await stateOf(request, at), at.sam)).toEqual([4, 2, 2]);
  expect(await cardsOf(request, at, at.sarah)).toEqual([]);

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator("[data-cast]")).toHaveCount(0, { timeout: 15_000 });
  const back = await stateOf(request, at);
  expect(castsOf(back, at.sam, LR)).toEqual([]);
  expect(slotsOf(back, at.sam)).toEqual([4, 3, 2]);
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Poisoned"]);

  await page.getByRole("button", { name: "Put it back", exact: true }).click();
  await expect(page.locator("[data-cast]").last()).toContainText("Sarah: no longer Poisoned.", { timeout: 15_000 });
  const put = await stateOf(request, at);
  expect(castsOf(put, at.sam, LR)).toHaveLength(1);
  expect(slotsOf(put, at.sam)).toEqual([4, 2, 2]);
  expect(await cardsOf(request, at, at.sarah)).toEqual([]);
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await backAndForth(page, request, at, (x) => x.tap(), async () => {
    for (const box of [await button(page, "Cast").boundingBox(), await card(page, "Sarah").boundingBox()]) {
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

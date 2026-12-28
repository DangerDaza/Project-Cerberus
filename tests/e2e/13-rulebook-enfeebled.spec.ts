import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Ray of Enfeeblement played by the app (docs/rulebook.md R105). Sam casts it at Walter Brask on the fight's screen,
// which says beforehand what the app keeps. Walter Brask fails the Constitution saving throw: his card says so, his
// next blow is rolled with Disadvantage because it is made with Strength, and a d8 comes off its damage. As his turn
// ends he makes the saving throw again. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3: a Dagger's 1d4 + 2 is 5, and 2 with the d8 off.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
/** The rule book's lines on the screen, and what was told to the narrator or done at a command. */
const lines = (page: Page) => screen(page).locator(".book-line, [data-fight-told]");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = (bonus: number) => ({ name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" });
const casting = (ability: string) => ({ ability, level: 3, slots: [4, 2], pact: null, dc: null, attack: null, spells: [{ name: "Ray of Enfeeblement", per: 0, asLevel: 0 }] });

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
const hpOf = (state: PlayState, who: number): number => state.rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;

/**
 * A story with Sarah and Walter Brask in its scene, and a fight begun: Sam acts first, Walter Brask second, Sarah,
 * who is on Sam's side, last. Sam knows Ray of Enfeeblement, with a spell save DC of 14: a Constitution saving throw
 * of 12 fails it. Everyone has a Dagger at +4, which hits everyone, and nobody's Dexterity is better than their
 * Strength: the Dagger is swung with Strength.
 */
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
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 9 }, attacks: [dagger(4)], casting: casting("int") } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.walter}/sheet`, { data: { scores: { ...SCORES, cha: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger(4)], casting: casting("cha") } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger(4)] } }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] } }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  return at;
}

async function open(page: Page, at: At): Promise<void> {
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked once Walter Brask's card says he is enfeebled. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  // Sam's Dagger puts the two beside each other, and Walter Brask answers it on his turn: 5 damage, as usual.
  await json(await request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.sam, targetId: at.walter, attack: "Dagger" } }));
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  const first = await stateOf(request, at);
  const usual = diceOf(first).findLast((d) => d.attack?.personId === at.walter)!;
  expect(usual.attack).toMatchObject({ targetId: at.sam, mode: "normal", hit: true });
  expect(usual.attack!.damage).toEqual([{ kind: "Piercing", dice: [3], sides: 4, plus: 2, total: 5 }]);
  expect(hpOf(first, at.sam)).toBe(35);
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });

  // The screen says what the app keeps of it before it is cast.
  await press(button(page, "Cast"));
  await press(spell(page, "Ray of Enfeeblement"));
  const keeps = screen(page).locator("[data-cast-keeps]");
  await expect(keeps).toContainText("On a failed saving throw: The target has Disadvantage on attack rolls, checks and saving throws made with Strength, and takes 1d8 off every damage roll for a minute");
  await expect(keeps).toContainText("On a successful one: The target's next attack has Disadvantage");
  await press(card(page, "Walter Brask"));
  await press(button(page, "Cast Ray of Enfeeblement"));
  await expect(card(page, "Walter Brask")).toContainText("enfeebled, -1d8 damage", { timeout: 15_000 });
  const made = diceOf(await stateOf(request, at)).at(-1)!;
  expect(made.cast).toMatchObject({ spell: "Ray of Enfeeblement", how: "slot", slot: 2, concentration: true, dc: 14 });
  expect(made.cast!.results[0]!.save).toMatchObject({ ability: "con", success: false });
  expect(made.gives).toMatchObject([{ what: "enfeebled", personId: at.walter, by: at.sam, until: "minute", save: { ability: "con", dc: 14 }, spell: "Ray of Enfeeblement" }]);
  await looked();

  // His turn: the app plays it. The blow is made with Strength, so with Disadvantage, and a d8 comes off its damage.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  const after = await stateOf(request, at);
  const weak = diceOf(after).findLast((d) => d.attack?.personId === at.walter)!;
  expect(weak.attack).toMatchObject({ targetId: at.sam, mode: "disadvantage", hit: true });
  expect(weak.attack!.because).toContain("Ray of Enfeeblement: Disadvantage on a roll made with Strength.");
  expect(weak.attack!.because).toContain("Ray of Enfeeblement: 1d8 off the damage roll, a 3.");
  expect(weak.attack!.damage).toEqual([{ kind: "Piercing", dice: [3], sides: 4, plus: -1, total: 2 }]);
  expect(hpOf(after, at.sam)).toBe(33);
  await expect(lines(page).filter({ hasText: "1d8 off the damage roll" })).toHaveCount(1);
  // As his turn ended he made the saving throw again, and failed it again: it stays.
  const again = diceOf(after).findLast((d) => d.check?.personId === at.walter)!;
  expect(again.check).toMatchObject({ kind: "save", ability: "con", success: false });
  await expect(card(page, "Walter Brask")).toContainText("enfeebled, -1d8 damage");
}

test("Ray of Enfeeblement is cast on the fight's screen, and the one who fails strikes with Disadvantage and a d8 off the damage", async ({ page, request }) => {
  const at = await begin(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

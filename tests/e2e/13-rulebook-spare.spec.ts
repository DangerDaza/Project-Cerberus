import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Spare the Dying (docs/rulebook.md R139). Sarah lies dying in a fight. On his turn Sam picks the cantrip from the
// screen: it says what the app does with it, it is refused at Walter Brask, who is on his feet, with the reason and
// with nothing spent, and cast at Sarah it makes her Stable. Her turn then comes with no Death Saving Throw. At a
// desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const ends = (page: Page) => screen(page).locator("[data-cast-ends]");
/** The rule book's lines on the screen. */
const lines = (page: Page) => screen(page).locator(".book-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [] };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (spells: string[]) => ({ ability: "wis", level: 1, slots: [2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const S = "Spare the Dying";
const KEEPS = "The app makes whoever it is cast on Stable: still at 0 Hit Points and Unconscious, and making no more Death Saving Throws. It is for somebody who is dying, and is not cast at anybody else.";
const REFUSED = "Walter Brask is not at 0 Hit Points, and Spare the Dying is for somebody who is.";
const DONE = "Spare the Dying takes hold of Sarah: no longer dying, still unconscious.";

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const fightPage = (at: At): string => `/#/world/${at.worldId}/story/${at.storyId}/fight`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const diceOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
const standing = (state: PlayState, id: number) => state.rulebook!.standing!.find((s) => s.personId === id)!.standing;

/** A fight: Sam, who knows Spare the Dying, acts first, then Walter Brask, then Sarah, who lies dying. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from work." },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: { scores: SCORES, proficiency: 2, vitals: { ...vitals, deathSaves: false, hpMax: 20, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting([S]) },
    sarah: { scores: SCORES, proficiency: 2, vitals: { ...vitals, deathSaves: true, hpMax: 20, ac: 12, initiative: 0 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 2, vitals: { ...vitals, deathSaves: false, hpMax: 20, ac: 12, initiative: 4 }, attacks: [dagger] },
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
  const fell = await json<PlayState>(await request.post(`${storyOf(at)}/book/hp`, { data: { personId: at.sarah, action: "damage", amount: 20 } }));
  expect(standing(fell, at.sarah).state).toBe("dying");
  await page.goto("about:blank");
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the spell's words or the refusal stand on the screen. */
async function spare(page: Page, request: APIRequestContext, at: At, press: (at: Locator) => Promise<void>, looked: (parts: Locator[]) => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sarah")).toContainText("dying");

  // The screen says what the app does with it before it is cast, and somebody has to be named.
  await press(button(page, "Cast"));
  await press(spell(page, S));
  await expect(ends(page)).toHaveText(KEEPS);
  await expect(button(page, `Cast ${S}`)).toBeDisabled();
  await looked([ends(page), button(page, `Cast ${S}`)]);

  // At somebody on their feet it is refused with the reason, and nothing is spent.
  const before = await stateOf(request, at);
  await press(card(page, "Walter Brask"));
  await press(button(page, `Cast ${S}`));
  const refusal = page.getByRole("alert").filter({ hasText: REFUSED });
  await expect(refusal).toBeVisible({ timeout: 15_000 });
  await looked([refusal]);
  const refused = await stateOf(request, at);
  expect(refused.messages).toHaveLength(before.messages.length);
  expect(standing(refused, at.sarah).state).toBe("dying");

  // At Sarah it is cast, and she is Stable.
  await press(card(page, "Sarah"));
  await press(button(page, `Cast ${S}`));
  await expect(lines(page).filter({ hasText: S }).last()).toContainText("Sarah: is Stable, no longer dying.", { timeout: 15_000 });
  await expect(card(page, "Sarah")).toContainText("no longer dying");
  await looked([card(page, "Sarah"), lines(page).filter({ hasText: S }).last()]);
  const cast = await stateOf(request, at);
  expect(standing(cast, at.sarah)).toMatchObject({ state: "stable", hp: 0 });
  expect(diceOf(cast).at(-1)!.cast).toMatchObject({ spell: S, results: [{ targetId: at.sarah, book: { type: "aid", by: S } }] });
  // What the narrator is given of it.
  expect(cast.messages.findLast((m) => m.dice?.cast)!.text).toContain(DONE);

  // A round goes by from here, so that the screen makes no move of its own: nobody rolls a Death Saving Throw for her.
  await page.goto("about:blank");
  for (let n = 0; n < 3; n++) await json(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  const later = await stateOf(request, at);
  expect(later.messages.some((m) => m.text.includes("Death Saving Throw"))).toBe(false);
  expect(standing(later, at.sarah)).toMatchObject({ state: "stable", hp: 0 });
}

test("Spare the Dying from the screen: refused at somebody on their feet, and cast at somebody dying it makes them Stable", async ({ page, request }) => {
  const at = await begin(page, request);
  await spare(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await spare(page, request, at, (x) => x.tap(), async (parts) => {
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

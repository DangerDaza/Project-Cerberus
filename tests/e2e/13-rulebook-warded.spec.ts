import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Sanctuary played by the app (docs/rulebook.md R102). Sarah wards herself in a fight. Sam's attack at her takes his
// Wisdom saving throw first, which fails: no attack roll is made, the attack is spent, and the fight's screen says it
// can still go to somebody else. Pressed at Walter Brask, it is made in full and costs nothing more. Sarah's own attack
// ends her ward. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const leftOf = (page: Page, what: string) => page.locator(`[data-left="${what}"]`);

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = (bonus: number) => ({ name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" });

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const lastLine = (state: PlayState): DiceRoll => state.messages.flatMap((m) => (m.dice ? [m.dice] : [])).at(-1)!;

/**
 * A story with Sarah and Walter Brask in its scene. Sarah casts with a Wisdom of 16, a spell save DC of 14, and acts
 * first. Sam has a Wisdom of 10 and a Dagger at +4, and acts before Walter, whose Armor Class is 12.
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
  const casting = { ability: "wis", level: 3, slots: [4, 2], pact: null, dc: null, attack: null, spells: [{ name: "Sanctuary", per: 0, asLevel: 0 }] };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 4 }, attacks: [dagger(4)] } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, { data: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger(1)], casting } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.walter}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger(1)] } }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the turned attack waits for somebody else. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  const story = storyOf(at);

  // The fight begins, and Sarah acts first: Sanctuary with nobody named is on its caster, for her Bonus Action.
  const begun = await json<PlayState>(
    await request.post(`${story}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "against", surprised: false }, { personId: at.walter, side: "against", surprised: false }] } }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sarah);
  const cast = await json<PlayState>(await request.post(`${story}/book/cast`, { data: { personId: at.sarah, spell: "Sanctuary", targets: [] } }));
  expect(lastLine(cast).gives).toEqual([{ what: "warded", personId: at.sarah, who: "Sarah", by: at.sarah, source: "Sanctuary", until: "minute", shows: true, cast: true, amount: 14 }]);
  expect(lastLine(cast).spends).toMatchObject({ costs: ["bonus", "slot"] });
  const passed = await json<PlayState>(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  expect(passed.rulebook!.fight!.turn).toBe(at.sam);

  // The fight's screen shows the ward on her card.
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sarah")).toContainText("warded");
  await expect(card(page, "Walter Brask")).not.toContainText("warded");

  // Sam attacks her. His Wisdom saving throw comes first: 12 against 14 fails. There is no attack roll, nothing is
  // done to her, and the attack is spent.
  await press(screen(page).getByRole("button", { name: "Attack", exact: true }));
  await press(card(page, "Sarah"));
  await expect(leftOf(page, "Action")).toHaveText("Action used", { timeout: 15_000 });
  const turned = await stateOf(request, at);
  const line = lastLine(turned);
  expect(line).not.toHaveProperty("attack");
  expect(line.check).toMatchObject({ personId: at.sam, kind: "save", ability: "wis", dc: 14, dice: [12], success: false });
  expect(line.turned).toEqual({ personId: at.sam, who: "Sam Calloway", targetId: at.sarah, target: "Sarah", source: "Sanctuary", by: at.sarah, kind: "attack", name: "Dagger" });
  expect(line.spends).toMatchObject({ personId: at.sam, costs: ["attack"] });
  expect(turned.messages.at(-1)!.text).toBe("Saving throw for Sam Calloway, Wisdom, against: Sanctuary. Difficulty: 14. d20 rolled 12, total 12. Failed. Sanctuary keeps Sam Calloway from striking at Sarah: nothing is done to Sarah.");
  // Being attacked ends nothing: she is warded still.
  await expect(card(page, "Sarah")).toContainText("warded");

  // "Either choose a new target or lose the attack": the screen says so, and the attack is still there to press.
  await expect(screen(page)).toContainText("The attack with Dagger was turned. Attack somebody else with it, or let it go.");
  await looked();

  // At Walter Brask it is the same attack, made in full: 12 and 4 hit his 12, and nothing more of the turn is spent.
  await press(screen(page).getByRole("button", { name: "Attack", exact: true }));
  await press(card(page, "Walter Brask"));
  await expect(screen(page)).not.toContainText("was turned", { timeout: 15_000 });
  const struck = await stateOf(request, at);
  expect(lastLine(struck).attack).toMatchObject({ personId: at.sam, targetId: at.walter, hit: true });
  expect(lastLine(struck).attack!.because).toContain("It is the attack that was turned from somebody else, made at Walter Brask instead: nothing more of the turn.");
  expect(lastLine(struck).spends).toEqual({ personId: at.sam, costs: [] });
  // One attack, and the turn holds no second: the app says so.
  const more = await request.post(`${story}/book/attack`, { data: { personId: at.sam, targetId: at.walter, attack: "Dagger" } });
  expect(more.status()).toBe(409);

  // Walter's turn passes, and a new round comes to Sarah. Her own attack ends her ward, and the line says so.
  await json(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  const round = await json<PlayState>(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  expect(round.rulebook!.fight!.turn).toBe(at.sarah);
  const hers = await json<PlayState>(await request.post(`${story}/book/attack`, { data: { personId: at.sarah, targetId: at.sam, attack: "Dagger" } }));
  expect(lastLine(hers).attack).toMatchObject({ personId: at.sarah, hit: true, lays: "Sanctuary ends for Sarah." });
  expect(hers.messages.at(-1)!.text).toContain("Sanctuary ends for Sarah.");

  // Unwarded, she is attacked as anyone is: no saving throw, and an attack roll.
  await json(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  const plain = lastLine(await json<PlayState>(await request.post(`${story}/book/attack`, { data: { personId: at.sam, targetId: at.sarah, attack: "Dagger" } })));
  expect(plain).not.toHaveProperty("turned");
  expect(plain.attack).toMatchObject({ personId: at.sam, targetId: at.sarah, hit: true });
  await page.reload();
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(card(page, "Sarah")).not.toContainText("warded");
}

test("Sanctuary turns an attack from whoever it wards, the attack goes to somebody else for nothing more, and the warded one's own attack ends it", async ({ page, request }) => {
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

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Command played by the app (docs/rulebook.md R104). Sam casts it on the fight's screen with the word chosen there,
// and Walter Brask's card says what he was told. On Walter's turn the app has him flee, the turn waits for the blow
// Sam may strike as he goes, and then passes by itself. The player's own character, told to halt, has nothing to
// press but the end of the turn. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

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
const casting = (ability: string) => ({ ability, level: 3, slots: [4, 2], pact: null, dc: null, attack: null, spells: [{ name: "Command", per: 0, asLevel: 0 }] });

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
 * who is on Sam's side, last. Sam and Walter Brask both know Command, with a spell save DC of 14: a Wisdom saving
 * throw of 12 fails it. Everyone has a Dagger at +4, which hits everyone.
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

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the turn waits for the blow. */
async function fled(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  // Sam's Dagger puts the two beside each other, and Walter Brask answers it on his turn.
  await json(await request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.sam, targetId: at.walter, attack: "Dagger" } }));
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });

  // The screen says what the app keeps of it, and asks whom it is for and which word before it is cast.
  await press(button(page, "Cast"));
  await press(spell(page, "Command"));
  const keeps = screen(page).locator("[data-cast-keeps]");
  await expect(keeps).toContainText("On a failed saving throw: the target follows the word on their next turn, and the app holds that turn to it.");
  await expect(keeps).toContainText("Flee: they spend the turn moving away with the Dash action.");
  await expect(button(page, "Cast Command")).toBeDisabled();
  await press(card(page, "Walter Brask"));
  await expect(button(page, "Cast Command")).toBeDisabled();
  const choice = screen(page).locator("[data-cast-choice]");
  await expect(choice.locator("option")).toHaveText(["Choose the command", "Approach", "Drop", "Flee", "Grovel", "Halt"]);
  await choice.selectOption("Flee");
  // The button is whole on the screen, beside the slot and the word or under them.
  const cast = (await button(page, "Cast Command").boundingBox())!;
  expect(cast.x).toBeGreaterThanOrEqual(0);
  expect(cast.x + cast.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await press(button(page, "Cast Command"));
  await expect(card(page, "Walter Brask")).toContainText("told to flee next turn", { timeout: 15_000 });
  await expect(lines(page).filter({ hasText: "Command" }).last()).toContainText("with the word Flee");
  const made = diceOf(await stateOf(request, at)).at(-1)!;
  expect(made.cast).toMatchObject({ spell: "Command", choice: "Flee", how: "slot", slot: 1, dc: 14 });
  expect(made.cast!.results[0]!.save).toMatchObject({ ability: "wis", success: false });
  expect(made.gives).toMatchObject([{ what: "commanded", personId: at.walter, by: at.sam, until: "their-start", word: "Flee", after: [{ what: "commanded", until: "turn", word: "Flee" }] }]);

  // On his turn the app has him run, and the turn waits: Sam, whom he leaves, may strike as he goes.
  await press(button(page, "End turn"));
  const strike = screen(page).locator("[data-strike-back]").getByRole("button", { name: "Strike at Walter Brask as they run" });
  await expect(strike).toBeVisible({ timeout: 20_000 });
  await expect(turn(page)).toHaveText("Walter Brask's turn");
  await expect(screen(page)).toContainText("Walter Brask moves out of reach. Strike as they go, or end their turn.");
  await expect(lines(page).last()).toContainText("Walter Brask follows Sam Calloway's command to flee: they spend the turn moving away from Sam Calloway as fast as they can, 60 feet with the Dash action.");
  await expect(card(page, "Walter Brask")).toContainText("told to flee");
  await expect(card(page, "Walter Brask")).not.toContainText("next turn");
  const ran = await stateOf(request, at);
  const went = diceOf(ran).at(-1)!;
  expect(went.tell).toMatchObject({ moved: { personId: at.walter, left: [at.sam], near: [], ran: true }, obeys: { personId: at.walter, word: "Flee" } });
  expect(went.spends).toEqual({ personId: at.walter, costs: ["action"], feet: 60, dash: true });
  expect(ran.rulebook!.fight!.turn).toBe(at.walter);
  // He struck nobody with this turn.
  expect(diceOf(ran).filter((d) => d.attack?.personId === at.walter)).toHaveLength(1);
  await looked();

  // The Opportunity Attack takes Sam's Reaction, and then the turn passes by itself.
  const before = hpOf(ran, at.walter);
  await press(strike);
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  const after = await stateOf(request, at);
  const blow = diceOf(after).findLast((d) => d.attack?.personId === at.sam)!;
  expect(blow.attack).toMatchObject({ targetId: at.walter, hit: true, chance: "An Opportunity Attack, as Walter Brask turns to run." });
  expect(blow.spends).toEqual({ personId: at.sam, costs: ["reaction"] });
  expect(hpOf(after, at.walter)).toBe(before - 5);
  await expect(card(page, "Walter Brask")).not.toContainText("told to");
  // The running was done once.
  expect(diceOf(after).filter((d) => d.tell?.obeys)).toHaveLength(1);
}

test("Command is cast with its word, the enemy who fails flees on their turn, and the turn waits for the blow that follows them", async ({ page, request }) => {
  const at = await begin(page, request);
  await fled(page, request, at, (x) => x.click());
});

test("the player's own character, told to halt, has only the end of the turn to press, and it says what they did", async ({ page, request }) => {
  const at = await begin(page, request);
  const story = storyOf(at);
  const next = async (): Promise<PlayState> => json<PlayState>(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  expect((await next()).rulebook!.fight!.turn).toBe(at.walter);
  const cast = await json<PlayState>(await request.post(`${story}/book/cast`, { data: { personId: at.walter, spell: "Command", targets: [at.sam], choice: "Halt" } }));
  expect(diceOf(cast).at(-1)!.cast!.results[0]!.save).toMatchObject({ success: false });
  await next();
  expect((await next()).rulebook!.fight!.turn).toBe(at.sam);

  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(screen(page)).toContainText("You were told to halt. End the turn.");
  await expect(card(page, "Sam Calloway")).toContainText("told to halt");
  await expect(button(page, "Attack")).toHaveCount(0);
  await expect(button(page, "Cast")).toHaveCount(0);
  // Asked for all the same, the app says why not.
  const refused = await request.post(`${story}/book/attack`, { data: { personId: at.sam, targetId: at.walter, attack: "Dagger" } });
  expect(refused.status()).toBe(409);
  expect(JSON.stringify(await refused.json())).toContain("Sam Calloway: Command: they follow the command Halt this turn, and nothing else fits in it but a Reaction.");

  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await expect(lines(page).filter({ hasText: "command to halt" })).toContainText("Sam Calloway follows Walter Brask's command to halt: they do not move, and take no action or Bonus Action.");
  await expect(card(page, "Sam Calloway")).not.toContainText("told to");
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await fled(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const strike = (await screen(page).locator("[data-strike-back]").getByRole("button").first().boundingBox())!;
    expect(strike.x).toBeGreaterThanOrEqual(0);
    expect(strike.x + strike.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

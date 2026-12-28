import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// A move a Command has somebody make goes through the areas on its way (docs/rulebook.md R123). Told to approach,
// Walter Brask walks into the spirits about Sam and makes their saving throw; told to flee, he runs out of the spikes
// he stands in and is hurt for every 5 feet of the way. The app makes both moves by itself on his turn. At a desk
// and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string) => ({ ability, level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: ["Command", "Spike Growth", "Spirit Guardians"].map((name) => ({ name, per: 0, asLevel: 0 })) });

const SETS_OUT = "Walter Brask follows Sam Calloway's command to approach: they move toward Sam Calloway by the shortest way.";
const GOES_IN = "Walter Brask goes into the spirits after Sam Calloway: 15 feet of movement.";
const ARRIVES = "Walter Brask is within 5 feet of Sam Calloway, and the turn ends.";
const FLEES = "Walter Brask follows Sam Calloway's command to flee: they spend the turn moving away from Sam Calloway as fast as they can, 60 feet with the Dash action.";
const OUT = "That takes Walter Brask out of the spikes: 40 feet of the way, since every foot there costs 1 extra.";
const KEEPS = "The move goes through what is on its way: out of a spell's area they stand in, and into one whoever commanded them stands in, with the saving throw and the damage that asks.";

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const diceOf = (state: PlayState): { text: string; dice: DiceRoll }[] => state.messages.flatMap((m) => (m.dice ? [{ text: m.text, dice: m.dice }] : []));
const hpOf = (state: PlayState, who: number): number => state.rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;

/**
 * A story with Sarah and Walter Brask in its scene, and a fight begun: Sam acts first, then Sarah, who is on his
 * side, and Walter Brask last. Sam and Sarah cast with a spell save DC of 14: a saving throw of 12 fails it. Walter
 * Brask has 80 Hit Points.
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
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("int") } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, { data: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 6 }, attacks: [dagger], casting: casting("wis") } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.walter}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] } }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] } })
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  return at;
}

async function open(page: Page, at: At): Promise<void> {
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

/** Command, cast on the fight's screen at Walter Brask with a word. */
async function commands(page: Page, word: string, press: (at: ReturnType<Page["locator"]>) => Promise<void>): Promise<void> {
  await press(button(page, "Cast"));
  await press(spell(page, "Command"));
  await expect(screen(page).locator("[data-cast-keeps]")).toContainText(KEEPS);
  await press(card(page, "Walter Brask"));
  await screen(page).locator("[data-cast-choice]").selectOption(word);
  await press(button(page, "Cast Command"));
  await expect(card(page, "Walter Brask")).toContainText(`told to ${word.toLowerCase()} next turn`, { timeout: 15_000 });
}

/** Told to approach, he walks into the spirits about Sam. `looked` is asked once the app has made the move. */
async function approached(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  // The spirits are about Sam since his first turn, around nobody, and a round has gone by.
  const story = storyOf(at);
  await json(await request.post(`${story}/book/cast`, { data: { personId: at.sam, spell: "Spirit Guardians", targets: [] } }));
  for (let n = 0; n < 3; n++) await json(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  expect((await stateOf(request, at)).rulebook!.fight!.turn).toBe(at.sam);
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("spirits around them");
  await expect(card(page, "Walter Brask")).not.toContainText("in the spirits");
  await commands(page, "Approach", press);
  const before = diceOf(await stateOf(request, at)).length;

  // Sam's turn ends, then Sarah's, and on his own the app has Walter Brask come.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  await expect(card(page, "Walter Brask")).toContainText("in the spirits");
  await expect(card(page, "Walter Brask")).not.toContainText("told to");
  await expect(screen(page)).toContainText(ARRIVES);

  const after = await stateOf(request, at);
  const lines = diceOf(after).slice(before);
  const texts = lines.map((l) => l.text);
  expect(texts).toContain(SETS_OUT);
  expect(texts).toContain(GOES_IN);
  expect(texts).toContain(ARRIVES);
  // The saving throw of whoever enters the spirits, once: 12 against 14 fails, for 3d8 with every die a 3.
  const saves = lines.filter((l) => l.dice.check?.personId === at.walter);
  expect(saves).toHaveLength(1);
  expect(saves[0]!.dice.check).toMatchObject({ ability: "wis", dc: 14, success: false });
  expect(hpOf(after, at.walter)).toBe(71);
  // He struck nobody: the turn held the command and nothing else.
  expect(lines.some((l) => l.dice.attack?.personId === at.walter)).toBe(false);
  await looked();
}

test("told to approach, an enemy walks into the spirits about whoever commanded them and makes their saving throw", async ({ page, request }) => {
  const at = await begin(page, request);
  await approached(page, request, at, (x) => x.click());
});

test("told to flee, an enemy runs out of the spikes they stand in and is hurt for every 5 feet of the way", async ({ page, request }) => {
  const at = await begin(page, request);
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await commands(page, "Flee", (x) => x.click());
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });

  // Sarah grows the spikes around him before his turn comes.
  await button(page, "Cast").click();
  await spell(page, "Spike Growth").click();
  await card(page, "Walter Brask").click();
  await button(page, "Cast Spike Growth").click();
  await expect(card(page, "Walter Brask")).toContainText("in the spikes", { timeout: 15_000 });
  const before = diceOf(await stateOf(request, at)).length;
  await button(page, "End turn").click();

  // The app has him run on his turn, and it passes by itself.
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  await expect(card(page, "Walter Brask")).not.toContainText("in the spikes");
  await expect(screen(page)).toContainText(OUT);
  const after = await stateOf(request, at);
  const lines = diceOf(after).slice(before);
  expect(lines.map((l) => l.text)).toContain(FLEES);
  expect(lines.map((l) => l.text)).toContain(OUT);
  // 40 feet of movement are 20 feet travelled: 2d4 four times, every die a 3.
  const spiked = lines.filter((l) => l.dice.book?.type === "damage" && l.dice.book.personId === at.walter && l.dice.book.from === "Spike Growth");
  expect(spiked).toHaveLength(4);
  expect(hpOf(after, at.walter)).toBe(56);
  expect(after.rulebook!.lasting ?? []).not.toContainEqual(expect.objectContaining({ what: "within", personId: at.walter }));
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await approached(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

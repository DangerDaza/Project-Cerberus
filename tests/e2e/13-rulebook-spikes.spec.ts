import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Spike Growth (docs/rulebook.md R119). Sam's spikes are cast from the screen around Walter Brask and Callum Reyes:
// nobody makes a saving throw, and standing there costs nothing. Callum Reyes, whom the way out could bring down,
// stays; Walter Brask gets out with the Dash action and takes the damage four times, each 5 feet a line of its own.
// Then the other way round: Sam stands in Walter Brask's spikes, and the button says what the way out costs before
// it is pressed. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3: 2d4 are 6 each time.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
/** The rule book's lines on the screen, and what was told to the narrator or done at a command. */
const lines = (page: Page) => screen(page).locator(".book-line, [data-fight-told]");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const SG = "Spike Growth";
const KEEPS =
  "Whoever it is cast around stands in the spikes while Spike Growth is held, where every foot of movement costs 1 extra, and takes 2d4 Piercing damage for every 5 feet they travel there. Getting out takes 40 feet of movement, and 2d4 Piercing damage 4 times on the way. Whoever goes in after them with a blow by hand takes it on the way in. Each 5 feet are damage of their own, and whoever is brought down goes no farther.";
const STANDS = "Walter Brask stands in the spikes while Spike Growth is held: 40 feet of movement to get out, and 2d4 Piercing damage for every 5 feet they travel there.";
const CAST = "Walter Brask and Callum Reyes stand in the spikes, where every foot of movement costs 1 extra: 2d4 Piercing damage for every 5 feet they travel there.";
const CALLUM_STAYS = "Callum Reyes stays in the spikes: the way out could bring them down.";
const WALTER_OUT = "Walter Brask gets out of the spikes with the Dash action: 40 feet of movement, since every foot there costs 1 extra.";
const SAM_OUT = "Sam Calloway gets out of the spikes with the Dash action: 40 feet of movement, since every foot there costs 1 extra.";
const why = (n: number): string => `Spike Growth: 2d4 Piercing damage for 5 feet travelled in the spikes (${n} of 4), 3 + 3 = 6.`;

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
  callum: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const diceOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
/** The lines of damage the spikes dealt somebody. */
const spikedOf = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.book?.type === "damage" && d.book.personId === who && d.book.from === SG);
const hpOf = (state: PlayState, who: number): number => state.rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;
const holdingOf = (state: PlayState, who: number): string => state.rulebook!.casting!.find((c) => c.personId === who)?.holding ?? "";

/** A story with Sarah, Walter Brask and Callum Reyes in its scene and a fight begun: Walter Brask acts first, then Sam, Sarah and Callum Reyes. */
async function begin(page: Page, request: APIRequestContext, sheets: { sam: object; walter: object; callum: object }): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "A quiet night",
        playerId: id("Sam Calloway"),
        scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Sarah"), id("Walter Brask"), id("Callum Reyes")],
        opening: "Sam gets home from a late shift.",
      },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask"), callum: id("Callum Reyes") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: sheets.sam,
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    walter: sheets.walter,
    callum: sheets.callum,
  };
  for (const who of ["sam", "sarah", "walter", "callum"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, {
      data: {
        do: "start",
        fighters: [
          { personId: at.sam, side: "with", surprised: false },
          { personId: at.sarah, side: "with", surprised: false },
          { personId: at.walter, side: "against", surprised: false },
          { personId: at.callum, side: "against", surprised: false },
        ],
      },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.walter);
  return at;
}

async function open(page: Page, at: At): Promise<void> {
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

/** It is Sam's turn, and Spike Growth is his to cast. Walter Brask has 80 Hit Points, Callum Reyes 20. */
async function druid(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(page, request, {
    sam: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [dagger], casting: casting("wis", [SG]) },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger] },
    callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 20, ac: 12, initiative: 0 }, attacks: [dagger] },
  });
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked once the round has been played. */
async function grow(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Spike Growth before it is cast.
  await press(button(page, "Cast"));
  await press(spell(page, SG));
  await expect(screen(page).locator("[data-cast-keeps]")).toHaveText(KEEPS);
  await press(card(page, "Walter Brask"));
  await press(card(page, "Callum Reyes"));
  await press(button(page, "Cast Spike Growth"));
  await expect(card(page, "Walter Brask")).toContainText("in the spikes", { timeout: 15_000 });
  await expect(card(page, "Callum Reyes")).toContainText("in the spikes");
  await expect(card(page, "Walter Brask").locator(".fighter-given").filter({ hasText: "in the spikes" })).toHaveAttribute("title", STANDS);
  // Nobody made a saving throw at the casting, and nobody was hurt by it.
  const made = await stateOf(request, at);
  const casts = diceOf(made).at(-1)!;
  expect(casts.cast!.results.every((r) => r.save === undefined && r.book === undefined)).toBe(true);
  expect(casts.cast!.own).toContain(CAST);
  expect(diceOf(made).filter((d) => d.check)).toHaveLength(0);
  expect(holdingOf(made, at.sam)).toBe(SG);

  // Sarah passes. Callum Reyes has 20 Hit Points, and the way out could take 32: he stays. Walter Brask has 80, and
  // nobody within his reach: he gets out with the Dash action, 20 feet travelled, 6 damage four times.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 60_000 });
  const round = await stateOf(request, at);
  expect(spikedOf(round, at.callum)).toHaveLength(0);
  expect(hpOf(round, at.callum)).toBe(20);
  const his = spikedOf(round, at.walter);
  expect(his).toHaveLength(4);
  expect(his.map((d) => (d.book as { because: string[] }).because[0])).toEqual([1, 2, 3, 4].map(why));
  expect(his.every((d) => (d.book as { taken: number }).taken === 6)).toBe(true);
  expect(hpOf(round, at.walter)).toBe(56);
  // No saving throw was made in the whole round.
  expect(diceOf(round).filter((d) => d.check)).toHaveLength(0);
  await expect(lines(page).filter({ hasText: CALLUM_STAYS })).toHaveCount(1);
  await expect(lines(page).filter({ hasText: WALTER_OUT })).toHaveCount(1);
  await expect(card(page, "Walter Brask")).not.toContainText("in the spikes");
  await expect(card(page, "Callum Reyes")).toContainText("in the spikes");
  // The spikes are Sam's still.
  expect(holdingOf(round, at.sam)).toBe(SG);
  await looked();
}

/** Sam stands in Walter Brask's spikes, and it is Sam's turn. */
async function caught(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(page, request, {
    sam: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [dagger] },
    walter: { scores: { ...SCORES, wis: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("wis", [SG]) },
    callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  });
  await json(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: SG, targets: [at.sam] } }));
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  // His turn began in the spikes, and nothing was asked of him.
  expect(diceOf(next).filter((d) => d.check)).toHaveLength(0);
  expect(hpOf(next, at.sam)).toBe(80);
  return at;
}

/** The way out, pressed with a mouse or a thumb. `looked` is asked before the button is pressed. */
async function out(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: (leave: ReturnType<Page["locator"]>) => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("in the spikes");
  // 40 feet are more than his 30: the way out takes the Dash action, and the button says what the way costs.
  await expect(button(page, "Leave the spikes")).toHaveCount(0);
  const leave = button(page, "Dash out of the spikes (4 \u00d7 2d4)");
  await expect(leave).toHaveAttribute("title", "The Dash action and 40 feet of movement: every foot there costs 1 extra, and 2d4 Piercing damage 4 times on the way");
  await looked(leave);
  await press(leave);
  await expect(lines(page).filter({ hasText: SAM_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("in the spikes");
  await expect(card(page, "Sam Calloway")).toContainText("56 of 80");
  const left = await stateOf(request, at);
  expect(spikedOf(left, at.sam)).toHaveLength(4);
  expect(hpOf(left, at.sam)).toBe(56);
  expect(diceOf(left).at(-1)!.lifts).toEqual([expect.objectContaining({ personId: at.sam, by: at.walter, source: SG })]);
  // The spikes are Walter Brask's still.
  expect(holdingOf(left, at.walter)).toBe(SG);
}

test("Spike Growth cast from the screen: whoever the way out could bring down stays, and whoever gets out takes the damage four times", async ({ page, request }) => {
  const at = await druid(page, request);
  await grow(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await druid(page, request);
  await grow(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const box = (await lines(page).filter({ hasText: WALTER_OUT }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("standing in somebody's spikes, the button says what the way out costs: \"Dash out of the spikes (4 \u00d7 2d4)\"", async ({ page, request }) => {
  const at = await caught(page, request);
  await out(page, request, at, (x) => x.click());
});

test("on a phone that button fits the screen", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await caught(page, request);
  await out(
    page,
    request,
    at,
    (x) => x.tap(),
    async (leave) => {
      const box = (await leave.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    },
  );
  await context.close();
});

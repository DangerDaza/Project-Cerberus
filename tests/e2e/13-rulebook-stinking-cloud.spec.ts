import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Stinking Cloud (docs/rulebook.md R114). Walter Brask's cloud is cast around Sam and Sarah: nobody makes a saving throw
// at the casting. Sam's turn begins in it with a Constitution saving throw that fails: he is Poisoned until that turn
// ends, the turn holds no action and no Bonus Action, and his move takes him out for 20 feet. Sarah's begins there with
// one that succeeds, and she has her whole turn. Then the other way round: Sam's own cloud around Walter Brask and
// Callum Reyes, whom the app plays; Sarah walks in after Walter Brask with no saving throw, and makes it as her next
// turn begins there. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
/** The rule book's lines on the screen, and what was told to the narrator or done at a command. */
const lines = (page: Page) => screen(page).locator(".book-line, [data-fight-told]");
/** The saving throws and checks the app rolled by itself. */
const checks = (page: Page) => screen(page).locator(".check-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, slots: number[], spells: string[]) => ({ ability, level: 5, slots, pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const SC = "Stinking Cloud";
const BEGINS = "Stinking Cloud, as their turn begins in the cloud";
const WHY = "Stinking Cloud: they can take no action and no Bonus Action this turn. Their move is theirs still.";
const LEFT = "Stinking Cloud: no action and no Bonus Action this turn";
const SAM_OUT = "Sam Calloway gets out of the cloud: 20 feet of movement.";
const SARAH_OUT = "Sarah gets out of the cloud: 20 feet of movement.";
const SARAH_IN = "Sarah goes into the cloud after Walter Brask: 15 feet of movement.";
const KEEPS =
  "In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in the cloud while Stinking Cloud is held, and makes a Constitution saving throw as each of their turns begins there. On a failed one they are Poisoned until that turn ends, and can take no action and no Bonus Action in it; their move is theirs still. Coming into the cloud asks no saving throw. Getting out takes 20 feet of movement.";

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
/** The saving throws somebody's turns began with in the cloud, the lines that began a way in, and somebody's blows. */
const beginsOf = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.check?.personId === who && d.label === BEGINS);
const wentIn = (state: PlayState): DiceRoll[] => diceOf(state).filter((d) => d.tell?.into);
const blows = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.attack?.personId === who);
/** What the turn has left, as the screen lists it, and the line that says whose turn it is and what to do. */
const none = (page: Page) => screen(page).locator('[data-left="none"]');
const hint = (page: Page) => screen(page).locator(".fight-turn");

/** A story with Sarah, Walter Brask and Callum Reyes in its scene and a fight begun: Sam and Sarah against the other two. */
async function begin(page: Page, request: APIRequestContext, sheets: { sam: object; sarah: object; walter: object; callum: object }, first: "sam" | "walter"): Promise<At> {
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
  for (const who of ["sam", "sarah", "walter", "callum"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: sheets[who] }));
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
  expect(begun.rulebook!.fight!.turn).toBe(at[first]);
  return at;
}

async function open(page: Page, at: At): Promise<void> {
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

/**
 * Walter Brask acts first, and his cloud is cast around Sam and Sarah before the screen opens. His spell save DC is
 * 15 (8 + 3 + 4). Nobody makes a saving throw at the casting. Sam's turn is next and begins in the cloud: his
 * Constitution saving throw is 12 and fails. Sarah's is 15 (12 + 3) and succeeds.
 */
async function clouded(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(
    page,
    request,
    {
      sam: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [dagger] },
      sarah: { scores: { ...SCORES, con: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, int: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("int", [0, 0, 2], [SC]) },
      callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "walter",
  );
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: SC, targets: [at.sam, at.sarah] } }));
  const made = diceOf(cast).at(-1)!;
  expect(made.cast!.results.every((r) => r.save === undefined)).toBe(true);
  expect(made.gives).toMatchObject([
    { what: "within", personId: at.sam, by: at.walter, source: SC, out: 20, flat: true, enters: { ability: "con", dc: 15, begins: true, then: [{ what: "poisoned", until: "turn" }, { what: "no-action", until: "turn" }] } },
    { what: "within", personId: at.sarah, by: at.walter, source: SC, out: 20, flat: true, enters: { ability: "con", dc: 15, begins: true } },
  ]);
  expect(made.cast!.own).toContain("Sam Calloway and Sarah stand in the cloud: a Constitution saving throw as each of their turns begins there.");
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  // Sam's turn began in the cloud: the app rolled his saving throw as it handed the turn over.
  expect(beginsOf(next, at.sam)).toHaveLength(1);
  expect(beginsOf(next, at.sam)[0]!.check).toMatchObject({ kind: "save", ability: "con", dc: 15, success: false, against: ["poisoned"] });
  expect(beginsOf(next, at.sam)[0]!.total).toBe(12);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the screen shows Sam's turn without an action. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("in the cloud");
  await expect(card(page, "Sam Calloway")).toContainText("no action, no Bonus Action");
  await expect(card(page, "Sarah")).toContainText("in the cloud");
  await expect(card(page, "Sarah")).not.toContainText("no action");
  await expect(card(page, "Walter Brask")).not.toContainText("in the cloud");
  await expect(checks(page).filter({ hasText: BEGINS })).toHaveCount(1);
  // What the turn has left says it, and so does the line under whose turn it is.
  await expect(none(page)).toHaveText(LEFT);
  await expect(hint(page)).toContainText("No action this turn. You can still move.");
  await expect(screen(page).locator('[data-left="Action"]')).toHaveText("Action none");
  await expect(screen(page).locator('[data-left="Bonus Action"]')).toHaveText("Bonus Action none");
  const out = button(page, "Leave the cloud");
  await expect(out).toBeEnabled();
  // The gas is no Difficult Terrain: a foot for a foot.
  await expect(out).toHaveAttribute("title", "20 feet of movement");
  await looked();

  // No blow is his to strike this turn, by hand or from afar: the app says why, and nothing is rolled.
  const refused = await request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.sam, targetId: at.walter, attack: "Dagger", how: "ranged" } });
  expect(refused.status()).toBe(409);
  expect(((await refused.json()) as { error: string }).error).toContain(WHY);
  expect(blows(await stateOf(request, at), at.sam)).toHaveLength(0);

  // His move is his: 20 feet take him out, Poisoned still until the turn ends.
  await press(out);
  await expect(lines(page).filter({ hasText: SAM_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("in the cloud");
  await expect(card(page, "Sam Calloway")).toContainText("no action, no Bonus Action");
  await expect(none(page)).toHaveText(LEFT);
  const left = diceOf(await stateOf(request, at));
  expect(left.findLast((d) => d.lifts?.some((l) => l.personId === at.sam))!.lifts).toEqual([{ personId: at.sam, by: at.walter, source: SC, what: "within" }]);
  expect(left.filter((d) => d.spends?.personId === at.sam && d.spends.feet === 20)).toHaveLength(1);

  // Sarah's turn begins in the cloud: 15 against 15, and the turn is hers whole.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await expect(checks(page).filter({ hasText: BEGINS })).toHaveCount(2);
  await expect(none(page)).toHaveCount(0);
  await expect(card(page, "Sam Calloway")).not.toContainText("no action");
  const hers = await stateOf(request, at);
  expect(beginsOf(hers, at.sarah)).toHaveLength(1);
  expect(beginsOf(hers, at.sarah)[0]!.check).toMatchObject({ kind: "save", ability: "con", dc: 15, success: true });
  expect(beginsOf(hers, at.sarah)[0]!.total).toBe(15);
  // She gets out, and strikes Walter Brask.
  await press(button(page, "Leave the cloud"));
  await expect(lines(page).filter({ hasText: SARAH_OUT })).toHaveCount(1, { timeout: 15_000 });
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => blows(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(1);
  await press(button(page, "End turn"));

  // Callum Reyes and Walter Brask are the app's, and the fight comes round to Sam, who stands outside the cloud: no
  // saving throw, and his whole turn.
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  const round = await stateOf(request, at);
  expect(beginsOf(round, at.sam)).toHaveLength(1);
  expect(round.rulebook!.casting!.find((c) => c.personId === at.walter)!.holding).toBe(SC);
  await expect(none(page)).toHaveCount(0);
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => blows(await stateOf(request, at), at.sam).length, { timeout: 15_000 }).toBe(1);
}

test("a turn that begins in a Stinking Cloud makes the Constitution saving throw: a failed one takes that turn's action and Bonus Action, and 20 feet of their move take them out", async ({ page, request }) => {
  const at = await clouded(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await clouded(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    for (const part of [button(page, "Leave the cloud"), none(page)]) {
      const box = (await part.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("cast from the screen, nobody makes the saving throw at the casting or on the way in: the app's fighters make it as their turns begin, and whoever failed only moves", async ({ page, request }) => {
  // Sam acts first, with a spell save DC of 14 (8 + 3 + 3). Walter Brask's Constitution saving throw is 12 and fails;
  // Callum Reyes's is 15 (12 + 3) and succeeds.
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [0, 0, 2], [SC]) },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
      walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
      callum: { scores: { ...SCORES, con: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "sam",
  );
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Stinking Cloud before it is cast.
  await button(page, "Cast").click();
  await spell(page, SC).click();
  await expect(screen(page).locator("[data-cast-keeps]")).toContainText(KEEPS);
  await card(page, "Walter Brask").click();
  await card(page, "Callum Reyes").click();
  await button(page, "Cast Stinking Cloud").click();
  await expect(card(page, "Walter Brask")).toContainText("in the cloud", { timeout: 15_000 });
  await expect(card(page, "Callum Reyes")).toContainText("in the cloud");
  await expect(card(page, "Sam Calloway")).not.toContainText("in the cloud");
  await expect(lines(page).filter({ hasText: "Walter Brask and Callum Reyes stand in the cloud: a Constitution saving throw as each of their turns begins there." })).toHaveCount(1);
  const cast = await stateOf(request, at);
  // Nothing is rolled at the casting.
  expect(diceOf(cast).at(-1)!.cast!.results.every((r) => r.save === undefined)).toBe(true);
  expect(diceOf(cast).filter((d) => d.check)).toHaveLength(0);
  expect(cast.rulebook!.casting!.find((c) => c.personId === at.sam)!.slots).toMatchObject([{ level: 3, left: 1, of: 2 }]);

  // Sarah walks in after Walter Brask: 15 feet, no saving throw, and her blow.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await card(page, "Walter Brask").click();
  await expect(lines(page).filter({ hasText: SARAH_IN })).toHaveCount(1, { timeout: 15_000 });
  await expect.poll(async () => blows(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(1);
  await expect(card(page, "Sarah")).toContainText("in the cloud");
  await expect(checks(page).filter({ hasText: BEGINS })).toHaveCount(0);
  const went = await stateOf(request, at);
  expect(wentIn(went)).toHaveLength(1);
  expect(wentIn(went)[0]!.spends).toEqual({ personId: at.sarah, costs: [], feet: 15 });
  expect(diceOf(went).filter((d) => d.check)).toHaveLength(0);

  // Walter Brask's turn begins in the cloud and he fails: with Sarah beside him he stays, and strikes nobody.
  // Callum Reyes's begins there and he succeeds: with nobody beside him he gets out, and has his blow.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  const round = await stateOf(request, at);
  expect(beginsOf(round, at.walter)).toHaveLength(1);
  expect(beginsOf(round, at.walter)[0]!.check).toMatchObject({ kind: "save", ability: "con", dc: 14, success: false });
  expect(beginsOf(round, at.walter)[0]!.check!.because).toContain("Walter Brask is Poisoned until this turn ends, and can take no action and no Bonus Action in it. Their move is theirs still.");
  expect(blows(round, at.walter)).toHaveLength(0);
  await expect(lines(page).filter({ hasText: `Walter Brask does nothing more. ${WHY}` })).toHaveCount(1);
  expect(beginsOf(round, at.callum)).toHaveLength(1);
  expect(beginsOf(round, at.callum)[0]!.check).toMatchObject({ kind: "save", ability: "con", dc: 14, success: true });
  expect(beginsOf(round, at.callum)[0]!.total).toBe(15);
  expect(blows(round, at.callum)).toHaveLength(1);
  await expect(lines(page).filter({ hasText: "Callum Reyes gets out of the cloud: 20 feet of movement." })).toHaveCount(1);
  await expect(card(page, "Walter Brask")).toContainText("in the cloud");
  await expect(card(page, "Walter Brask")).not.toContainText("no action");
  await expect(card(page, "Callum Reyes")).not.toContainText("in the cloud");
  expect(round.rulebook!.casting!.find((c) => c.personId === at.sam)!.holding).toBe(SC);

  // Sarah stands in Sam's cloud still: her next turn begins there with the saving throw, 12 against 14.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await expect(none(page)).toHaveText(LEFT);
  await expect(hint(page)).toContainText("No action this turn. They can still move.");
  const hers = await stateOf(request, at);
  expect(beginsOf(hers, at.sarah)).toHaveLength(1);
  expect(beginsOf(hers, at.sarah)[0]!.check).toMatchObject({ kind: "save", ability: "con", dc: 14, success: false });
});

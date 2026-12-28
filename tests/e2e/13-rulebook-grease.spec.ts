import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Grease, and whoever stands in it (docs/rulebook.md R108). Walter Brask's grease appears under Sam and Sarah: each
// makes the saving throw at the casting, and both stand in it whatever it came to. Sam stays, and makes the saving
// throw again as his turn ends there. Sarah cannot walk up to strike from inside, and leaves for 10 feet. Then the
// other way round: Sam's grease under Walter Brask, whom the app plays, and he gets up, gets out and strikes. At a
// desk and on a phone.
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
const casting = (ability: string, slots: number[], spells: string[]) => ({ ability, level: 3, slots, pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const SARAH_OUT = "Sarah gets out of the grease: 10 feet of movement, since every foot there costs 1 extra.";
const SAM_OUT = "Sam Calloway gets out of the grease: 10 feet of movement, since every foot there costs 1 extra.";
const WALK_FIRST = 'Sarah stands in the grease, and Walter Brask is not within their reach. Get out first ("Leave the grease", 10 feet of movement)';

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
/** The saving throws somebody's turns ended with in the grease. */
const ends = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.check?.due && d.check.personId === who);

/** A story with Sarah and Walter Brask in its scene and a fight begun, Sam and Sarah against Walter Brask. */
async function begin(page: Page, request: APIRequestContext, sheets: { sam: object; sarah: object; walter: object }, first: "sam" | "walter"): Promise<At> {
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
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: sheets[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] } }),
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
 * Walter Brask acts first, and his Grease is cast under Sam and Sarah before the screen opens. His spell save DC is
 * 15 (8 + 3 + 4). Sam adds nothing to a Dexterity saving throw: 12 fails, and he is Prone. Sarah's is 15 (12 + 3) and
 * succeeds. Both stand in the grease.
 */
async function greased(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(
    page,
    request,
    {
      sam: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 4 }, attacks: [dagger] },
      sarah: { scores: { ...SCORES, dex: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, cha: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("cha", [2], ["Grease"]) },
    },
    "walter",
  );
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: "Grease", targets: [at.sam, at.sarah] } }));
  const made = diceOf(cast).at(-1)!;
  expect(made.cast!.results.map((r) => r.save?.success)).toEqual([false, true]);
  expect(made.gives).toMatchObject([
    { what: "prone", personId: at.sam, by: at.walter, source: "Grease" },
    { what: "within", personId: at.sam, by: at.walter, source: "Grease", out: 10, enters: { ability: "dex", dc: 15, when: "end" } },
    { what: "within", personId: at.sarah, by: at.walter, source: "Grease", out: 10, enters: { ability: "dex", dc: 15, when: "end" } },
  ]);
  expect(made.cast!.own).toContain("Sam Calloway and Sarah stand in the grease: a Dexterity saving throw as each of their turns ends there.");
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the screen offers Sam his way out. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  // Prone from the casting, Sam got up as his turn began. Both stand in the grease.
  await expect(card(page, "Sam Calloway")).toContainText("in the grease");
  await expect(card(page, "Sam Calloway")).not.toContainText("on the ground");
  await expect(card(page, "Sarah")).toContainText("in the grease");
  const out = button(page, "Leave the grease");
  await expect(out).toBeEnabled();
  await expect(out).toHaveAttribute("title", "10 feet of movement: every foot there costs 1 extra");
  await looked();

  // He stays, and his turn ends there: 12 against 15, and he is Prone again.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await expect(checks(page).filter({ hasText: "Grease, as their turn ends in the grease" })).toHaveCount(1);
  await expect(checks(page).filter({ hasText: "Sam Calloway is Prone in the grease." })).toHaveCount(1);
  await expect(card(page, "Sam Calloway")).toContainText("on the ground");
  const first = await stateOf(request, at);
  const his = ends(first, at.sam);
  expect(his).toHaveLength(1);
  expect(his[0]!.check).toMatchObject({ kind: "save", ability: "dex", dc: 15, dice: [12], success: false });
  expect(his[0]!.gives).toMatchObject([{ what: "prone", personId: at.sam, by: at.walter, source: "Grease" }]);

  // From inside nobody walks up to strike: a press on Walter Brask's card is a blow with what is in hand, and the
  // screen says why it is refused.
  await press(card(page, "Walter Brask"));
  await expect(page.getByText(WALK_FIRST, { exact: false })).toBeVisible({ timeout: 15_000 });
  expect(diceOf(await stateOf(request, at)).some((d) => d.attack)).toBe(false);

  // Sarah leaves: 10 of her 30 feet, and no saving throw as her turn ends.
  await press(out);
  await expect(lines(page).filter({ hasText: SARAH_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sarah")).not.toContainText("in the grease");
  await expect(out).toHaveCount(0);
  const walked = diceOf(await stateOf(request, at)).at(-1)!;
  expect(walked.tell).toMatchObject({ says: SARAH_OUT, out: { personId: at.sarah, by: at.walter, source: "Grease" } });
  expect(walked.spends).toEqual({ personId: at.sarah, costs: [], feet: 10 });

  // Walter Brask's turn is the app's. Sam gets up as his own begins, for half his Speed, and the rest takes him out.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
  expect(ends(await stateOf(request, at), at.sarah)).toHaveLength(0);
  await expect(card(page, "Sam Calloway")).not.toContainText("on the ground");
  await expect(out).toBeEnabled();
  await press(out);
  await expect(lines(page).filter({ hasText: SAM_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("in the grease");
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  expect(ends(await stateOf(request, at), at.sam)).toHaveLength(1);
}

test("whoever stands in the grease makes the saving throw again as their turn ends there, and is offered the way out", async ({ page, request }) => {
  const at = await greased(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await greased(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const box = (await button(page, "Leave the grease").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("an enemy the app plays gets up, gets out of the grease and strikes", async ({ page, request }) => {
  // Sam acts first, with a spell save DC of 14 (8 + 3 + 3). Walter Brask adds nothing to a Dexterity saving throw: 12
  // fails. He has a Dagger and nothing that reaches farther.
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [4], ["Grease"]) },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
      walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
    },
    "sam",
  );
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Grease before it is cast.
  await button(page, "Cast").click();
  await spell(page, "Grease").click();
  await expect(screen(page).locator("[data-cast-keeps]")).toContainText(
    "On a failed saving throw: The target is Prone until their next turn begins. Whoever it is cast around stands in the grease for a minute, and makes the Dexterity saving throw again as each of their turns ends there. Getting out takes 10 feet of movement.",
  );
  await card(page, "Walter Brask").click();
  await button(page, "Cast Grease").click();
  await expect(card(page, "Walter Brask")).toContainText("in the grease", { timeout: 15_000 });
  await expect(card(page, "Walter Brask")).toContainText("on the ground");
  const made = diceOf(await stateOf(request, at)).at(-1)!;
  expect(made.cast!.results[0]!.save).toMatchObject({ ability: "dex", dc: 14, success: false });
  expect(made.cast!.own).toContain("Walter Brask stands in the grease: a Dexterity saving throw as each of their turns ends there.");

  // His turn: he gets up, gets out for 10 feet, walks up and strikes. Out of the grease, no saving throw as it ends.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  const after = await stateOf(request, at);
  const went = diceOf(after).filter((d) => d.tell?.out);
  expect(went).toHaveLength(1);
  expect(went[0]!.tell).toMatchObject({ says: "Walter Brask gets out of the grease: 10 feet of movement, since every foot there costs 1 extra.", out: { personId: at.walter, by: at.sam, source: "Grease" } });
  expect(diceOf(after).some((d) => d.attack?.personId === at.walter)).toBe(true);
  expect(ends(after, at.walter)).toHaveLength(0);
  await expect(lines(page).filter({ hasText: "Walter Brask gets out of the grease: 10 feet of movement, since every foot there costs 1 extra." })).toHaveCount(1);
  await expect(card(page, "Walter Brask")).not.toContainText("in the grease");
  await expect(card(page, "Walter Brask")).not.toContainText("on the ground");
});

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Entangle's plants (docs/rulebook.md R111). Walter Brask's Entangle goes up around Sam and Sarah: Sam fails the
// saving throw and is held, Sarah makes it, and both stand in the plants. Sam breaks free and is in the plants
// still, and gets out for 20 feet. Sarah cannot walk up to strike from inside, gets out, and strikes. Then the other
// way round: Sam's Entangle around Walter Brask, whom the app plays, and Sarah goes into the plants after him for 10
// feet with no saving throw. At a desk and on a phone.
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

const SAM_OUT = "Sam Calloway gets out of the plants: 20 feet of movement, since every foot there costs 1 extra.";
const SARAH_OUT = "Sarah gets out of the plants: 20 feet of movement, since every foot there costs 1 extra.";
const WALK_FIRST = 'Sarah stands in the plants, and Walter Brask is not within their reach. Get out first ("Leave the plants", 20 feet of movement)';
const WENT_IN = "Sarah goes into the plants after Walter Brask: 10 feet of movement, since every foot there costs 1 extra.";
const KEEPS = "Whoever it is cast around stands in the plants while Entangle is held, where every foot of movement costs 1 extra. Getting out takes 20 feet of movement.";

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
/** Every saving throw or check of the app's own that somebody made, the lines that took somebody into the plants, and somebody's blows. */
const checksOf = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.check?.personId === who);
const wentIn = (state: PlayState): DiceRoll[] => diceOf(state).filter((d) => d.tell?.into);
const blows = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.attack?.personId === who);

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
 * Walter Brask acts first, and his Entangle goes up around Sam and Sarah before the screen opens. His spell save DC
 * is 15 (8 + 3 + 4). Sam's Strength saving throw is 14 (12 + 2) and fails; his Strength (Athletics) check is 17
 * (12 + 2 + 3, he is proficient) and breaks the hold. Sarah's saving throw is 15 (12 + 3) and succeeds.
 */
async function entangled(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, str: 14 }, proficiency: 3, skills: ["athletics"], vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 4 }, attacks: [dagger] },
      sarah: { scores: { ...SCORES, str: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, cha: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("cha", [2], ["Entangle"]) },
    },
    "walter",
  );
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: "Entangle", targets: [at.sam, at.sarah] } }));
  const made = diceOf(cast).at(-1)!;
  expect(made.cast!.results.map((r) => r.save?.success)).toEqual([false, true]);
  expect(made.gives).toMatchObject([
    { what: "restrained", personId: at.sam, by: at.walter, source: "Entangle", breaks: 15 },
    { what: "within", personId: at.sam, by: at.walter, source: "Entangle", out: 20 },
    { what: "within", personId: at.sarah, by: at.walter, source: "Entangle", out: 20 },
  ]);
  expect(made.cast!.own).toContain("Sam Calloway and Sarah stand in the plants, where every foot of movement costs 1 extra.");
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the screen offers Sam the way out. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("restrained");
  await expect(card(page, "Sam Calloway")).toContainText("in the plants");
  await expect(card(page, "Sarah")).toContainText("in the plants");
  await expect(card(page, "Sarah")).not.toContainText("restrained");
  const out = button(page, "Leave the plants");
  // Held, Sam goes nowhere.
  await expect(out).toBeDisabled();

  // His action: 17 against 15. Free of the plants' hold, he stands in them still.
  await press(button(page, "Break free of Entangle"));
  await expect(lines(page).filter({ hasText: "Sam Calloway strains to break free of Entangle." })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("restrained");
  await expect(card(page, "Sam Calloway")).toContainText("in the plants");
  await expect(out).toBeEnabled();
  await expect(out).toHaveAttribute("title", "20 feet of movement: every foot there costs 1 extra");
  await looked();

  // The feet of the same turn take him out.
  await press(out);
  await expect(lines(page).filter({ hasText: SAM_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("in the plants");
  const walked = diceOf(await stateOf(request, at)).at(-1)!;
  expect(walked.spends).toEqual({ personId: at.sam, costs: [], feet: 20 });
  expect(walked.lifts).toEqual([{ personId: at.sam, by: at.walter, source: "Entangle" }]);

  // Sarah's turn. The plants ask no saving throw of whoever stays in them.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  expect(checksOf(await stateOf(request, at), at.sarah)).toHaveLength(0);
  await expect(card(page, "Sarah")).toContainText("in the plants");

  // From inside nobody walks up to strike: a press on Walter Brask's card is a blow with what is in hand, and the
  // screen says why it is refused.
  await press(card(page, "Walter Brask"));
  await expect(page.getByText(WALK_FIRST, { exact: false })).toBeVisible({ timeout: 15_000 });
  expect(blows(await stateOf(request, at), at.sarah)).toHaveLength(0);

  // She gets out for 20 of her 30 feet, walks up and strikes.
  await press(out);
  await expect(lines(page).filter({ hasText: SARAH_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sarah")).not.toContainText("in the plants");
  await expect(out).toHaveCount(0);
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => blows(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(1);
  const after = await stateOf(request, at);
  expect(blows(after, at.sarah)[0]!.attack).toMatchObject({ targetId: at.walter, mode: "normal" });
  // Walter Brask stands outside his own plants: nobody went into them for that blow.
  expect(wentIn(after)).toHaveLength(0);

  // Walter Brask's turn is the app's, and the fight goes on.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
  expect((await stateOf(request, at)).rulebook!.casting!.find((c) => c.personId === at.walter)!.holding).toBe("Entangle");
}

test("whoever Entangle is cast around stands in its plants, held or not, and gets out for 20 feet", async ({ page, request }) => {
  const at = await entangled(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await entangled(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const box = (await button(page, "Leave the plants").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("going into the plants after somebody costs 10 feet and asks no saving throw, and an enemy the app plays strikes from where he stands", async ({ page, request }) => {
  // Sam acts first, with a spell save DC of 14 (8 + 3 + 3). Walter Brask's Strength saving throw is 15 (12 + 3).
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [4], ["Entangle"]) },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, str: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "sam",
  );
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Entangle before it is cast.
  await button(page, "Cast").click();
  await spell(page, "Entangle").click();
  await expect(screen(page).locator("[data-cast-keeps]")).toContainText(KEEPS);
  await card(page, "Walter Brask").click();
  await button(page, "Cast Entangle").click();
  await expect(card(page, "Walter Brask")).toContainText("in the plants", { timeout: 15_000 });
  await expect(card(page, "Walter Brask")).not.toContainText("restrained");
  await expect(lines(page).filter({ hasText: "Walter Brask stands in the plants, where every foot of movement costs 1 extra." })).toHaveCount(1);

  // Sarah's blow by hand takes her into the plants: 10 feet, no saving throw, and the blow falls in the same press.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await card(page, "Walter Brask").click();
  await expect(lines(page).filter({ hasText: WENT_IN })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sarah")).toContainText("in the plants");
  const struck = await stateOf(request, at);
  expect(diceOf(struck).slice(-2).map((d) => (d.tell?.into ? "in" : d.attack ? "blow" : "other"))).toEqual(["in", "blow"]);
  expect(wentIn(struck)[0]).toMatchObject({ spends: { personId: at.sarah, costs: [], feet: 10 }, gives: [{ what: "within", personId: at.sarah, by: at.sam, source: "Entangle", out: 10 }] });
  expect(checksOf(struck, at.sarah)).toHaveLength(0);
  expect(blows(struck, at.sarah)[0]!.attack).toMatchObject({ targetId: at.walter, mode: "normal" });

  // His turn: Sarah stands within his reach, so he strikes her from where he stands and stays in the plants.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 30_000 });
  const after = await stateOf(request, at);
  expect(blows(after, at.walter).length).toBeGreaterThan(0);
  expect(blows(after, at.walter).every((b) => b.attack!.targetId === at.sarah)).toBe(true);
  expect(diceOf(after).some((d) => d.tell?.out)).toBe(false);
  await expect(card(page, "Walter Brask")).toContainText("in the plants");
});

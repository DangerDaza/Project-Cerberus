import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Moonbeam (docs/rulebook.md R112). Walter Brask's Moonbeam comes down on Sam and Sarah: both stand in the beam. Sam's
// turn ends there, and the app rolls his saving throw with the beam's damage in one line; Sarah gets out for 5 feet
// and makes none. Then the other way round: Sam's Moonbeam on Walter Brask, whom the app plays, and on a later turn
// Sam moves the beam onto Callum Reyes with a Magic action. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3: the beam's 2d10 come to 6, and half of that is 3.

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

const ENDS = "Moonbeam, as their turn ends in the beam";
const SARAH_OUT = "Sarah gets out of the beam: 5 feet of movement.";
const KEEPS =
  "Whoever it is cast around stands in the beam while Moonbeam is held, and makes the Constitution saving throw again as each of their turns ends there, for the spell's damage again or half of it on a success. Getting out takes 5 feet of movement. On a later turn, casting Moonbeam again from the fight's screen moves the beam for a Magic action: it is on whoever is pressed then, and whoever it moves onto makes the saving throw.";
const MOVED = "The beam moves onto Callum Reyes. Walter Brask stands in it no more.";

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
/** The saving throws somebody's turns ended with in the beam, the lines that took somebody into it, and somebody's blows. */
const endsOf = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.check?.personId === who && d.label === ENDS);
const wentIn = (state: PlayState): DiceRoll[] => diceOf(state).filter((d) => d.tell?.into);
const blows = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.attack?.personId === who);
const hpOf = (state: PlayState, who: number): number => state.rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;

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
  // The turns here are the plain rules' (docs/rulebook.md R210): what is tested is the spell, not whom an enemy goes for.
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full", foesPlain: true } }));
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
 * Walter Brask acts first, and his Moonbeam comes down on Sam and Sarah before the screen opens. His spell save DC is
 * 15 (8 + 3 + 4). Sam's Constitution saving throw is 12 and fails: 6 Radiant damage. Sarah's is 15 (12 + 3) and
 * succeeds: 3.
 */
async function moonlit(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(
    page,
    request,
    {
      sam: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 4 }, attacks: [dagger] },
      sarah: { scores: { ...SCORES, con: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, cha: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("cha", [0, 2], ["Moonbeam"]) },
      callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "walter",
  );
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: "Moonbeam", targets: [at.sam, at.sarah] } }));
  const made = diceOf(cast).at(-1)!;
  expect(made.cast!.results.map((r) => r.save?.success)).toEqual([false, true]);
  expect(made.gives).toMatchObject([
    { what: "within", personId: at.sam, by: at.walter, source: "Moonbeam", out: 5, flat: true, enters: { ability: "con", dc: 15, when: "end", once: true, hurts: { count: 2, sides: 10, kind: "Radiant", half: true } } },
    { what: "within", personId: at.sarah, by: at.walter, source: "Moonbeam", out: 5, flat: true },
  ]);
  expect(made.cast!.own).toContain("Sam Calloway and Sarah stand in the beam: a Constitution saving throw as each of their turns ends there.");
  expect(hpOf(cast, at.sam)).toBe(34);
  expect(hpOf(cast, at.sarah)).toBe(77);
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the screen offers Sarah the way out. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("in the beam");
  await expect(card(page, "Sarah")).toContainText("in the beam");
  const out = button(page, "Leave the beam");
  await expect(out).toBeEnabled();
  // The beam is no Difficult Terrain: a foot for a foot.
  await expect(out).toHaveAttribute("title", "5 feet of movement");

  // Sam stays, and his turn ends in the beam: the saving throw, 12 against 15, and its 6 Radiant damage in one line.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await expect(checks(page).filter({ hasText: ENDS })).toHaveCount(1);
  const ended = await stateOf(request, at);
  expect(endsOf(ended, at.sam)).toHaveLength(1);
  expect(endsOf(ended, at.sam)[0]!.check).toMatchObject({ kind: "save", ability: "con", dc: 15, success: false, due: { by: at.walter, source: "Moonbeam" } });
  expect(endsOf(ended, at.sam)[0]!.total).toBe(12);
  expect(endsOf(ended, at.sam)[0]!.book).toMatchObject({ type: "damage", personId: at.sam, amount: 6, kind: "Radiant", taken: 6, from: "Moonbeam" });
  expect(endsOf(ended, at.sam)[0]!.check!.because).toContain("Moonbeam: 2d10 Radiant damage, 3 + 3 = 6.");
  expect(hpOf(ended, at.sam)).toBe(28);
  await expect(card(page, "Sam Calloway")).toContainText("in the beam");
  await looked();

  // Sarah gets out for 5 of her 30 feet, walks up and strikes; her turn ends outside the beam, with no saving throw.
  await press(out);
  await expect(lines(page).filter({ hasText: SARAH_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sarah")).not.toContainText("in the beam");
  const walked = diceOf(await stateOf(request, at)).at(-1)!;
  expect(walked.spends).toEqual({ personId: at.sarah, costs: [], feet: 5 });
  expect(walked.lifts).toEqual([{ personId: at.sarah, by: at.walter, source: "Moonbeam" }]);
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => blows(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(1);
  await press(button(page, "End turn"));

  // Callum Reyes and Walter Brask are the app's, and the fight comes round to Sam, who stands in the beam still.
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  const after = await stateOf(request, at);
  expect(endsOf(after, at.sarah)).toHaveLength(0);
  expect(hpOf(after, at.sarah)).toBeLessThanOrEqual(77);
  expect(after.rulebook!.casting!.find((c) => c.personId === at.walter)!.holding).toBe("Moonbeam");
  await expect(card(page, "Sam Calloway")).toContainText("in the beam");
  await expect(checks(page).filter({ hasText: ENDS })).toHaveCount(1);
}

test("whoever Moonbeam is cast around stands in the beam: the saving throw and its damage as a turn ends there, and 5 feet to get out", async ({ page, request }) => {
  const at = await moonlit(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await moonlit(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const box = (await button(page, "Leave the beam").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("on a later turn the beam moves for a Magic action: whoever it moves onto makes the saving throw, and whoever it left stands in it no more", async ({ page, request }) => {
  // Sam acts first, with a spell save DC of 14 (8 + 3 + 3). Nobody adds anything to a Constitution saving throw: 12 fails.
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [0, 3], ["Moonbeam"]) },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
      walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
      callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "sam",
  );
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Moonbeam before it is cast.
  await button(page, "Cast").click();
  await spell(page, "Moonbeam").click();
  await expect(screen(page).locator("[data-cast-keeps]")).toContainText(KEEPS);
  await card(page, "Walter Brask").click();
  await button(page, "Cast Moonbeam").click();
  await expect(card(page, "Walter Brask")).toContainText("in the beam", { timeout: 15_000 });
  await expect(lines(page).filter({ hasText: "Walter Brask stands in the beam: a Constitution saving throw as each of their turns ends there." })).toHaveCount(1);
  const cast = await stateOf(request, at);
  expect(hpOf(cast, at.walter)).toBe(74);
  expect(cast.rulebook!.casting!.find((c) => c.personId === at.sam)!.slots).toMatchObject([{ level: 2, left: 2, of: 3 }]);

  // In the turn it was cast in the beam does not move.
  await button(page, "Cast").click();
  await expect(spell(page, "Moonbeam")).toContainText("Not this turn");
  await expect(spell(page, "Moonbeam")).toBeDisabled();

  // Sarah's blow by hand reaches Walter Brask from the beam's edge: nobody goes in.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await card(page, "Walter Brask").click();
  await expect.poll(async () => blows(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(1);
  expect(wentIn(await stateOf(request, at))).toHaveLength(0);
  await expect(card(page, "Sarah")).not.toContainText("in the beam");

  // Walter Brask's turn is the app's: Sarah stands within his reach, so he strikes from where he stands, and his
  // turn ends in the beam for 6 more. Callum Reyes's follows, and the fight comes round to Sam.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  const round = await stateOf(request, at);
  expect(endsOf(round, at.walter)).toHaveLength(1);
  expect(endsOf(round, at.walter)[0]!.book).toMatchObject({ type: "damage", amount: 6, taken: 6, from: "Moonbeam" });
  expect(endsOf(round, at.callum)).toHaveLength(0);
  await expect(card(page, "Walter Brask")).toContainText("in the beam");
  const before = hpOf(round, at.callum);

  // Now it moves: no spell slot, a Magic action, and it is on whoever is pressed.
  await button(page, "Cast").click();
  await expect(spell(page, "Moonbeam")).toContainText("Move it");
  await spell(page, "Moonbeam").click();
  await expect(screen(page)).toContainText("Press everyone the beam is on after the move, then move it.");
  await card(page, "Callum Reyes").click();
  await button(page, "Move Moonbeam").click();
  await expect(lines(page).filter({ hasText: MOVED })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Callum Reyes")).toContainText("in the beam");
  await expect(card(page, "Walter Brask")).not.toContainText("in the beam");
  const moved = await stateOf(request, at);
  const line = diceOf(moved).at(-1)!;
  expect(line.cast).toMatchObject({ spell: "Moonbeam", how: "again" });
  expect(line.cast!.results.map((r) => [r.targetId, r.save?.success])).toEqual([[at.callum, false]]);
  expect(line.spends).toEqual({ personId: at.sam, costs: ["magic"] });
  expect(line.lifts).toEqual([{ personId: at.walter, what: "within", by: at.sam, source: "Moonbeam" }]);
  expect(hpOf(moved, at.callum)).toBe(before - 6);
  // The spell slots are as they were, and Sam holds the spell still.
  const sam = moved.rulebook!.casting!.find((c) => c.personId === at.sam)!;
  expect(sam.slots).toMatchObject([{ level: 2, left: 2, of: 3 }]);
  expect(sam.holding).toBe("Moonbeam");
});

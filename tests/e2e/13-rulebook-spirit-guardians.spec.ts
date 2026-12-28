import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Spirit Guardians (docs/rulebook.md R113). Walter Brask's spirits are cast around Sam: nobody makes a saving throw at
// the casting, Sam stands in the spirits with half his Speed and strikes Walter Brask from inside them, and as his
// turn ends there the app rolls his saving throw with the spirits' damage in one line. Sarah walks up to strike Walter
// Brask: she goes in for 15 feet and makes the saving throw at once, and none again as that turn ends. A round on Sam
// gets out for 15 feet. Then the other way round: Sam's own spirits around Walter Brask, whom the app plays, Sarah
// spared, and on a later turn Sam walks up to Callum Reyes, who is in the spirits from then on. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3: the spirits' 3d8 come to 9, and half of that is 4.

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

const SG = "Spirit Guardians";
const ENDS = "Spirit Guardians, as their turn ends in the spirits";
const COMES = "Spirit Guardians, as they come into the spirits";
const SARAH_IN = "Sarah goes into the spirits after Walter Brask: 15 feet of movement.";
const SAM_OUT = "Sam Calloway gets out of the spirits: 15 feet of movement.";
const OVER = "Sam Calloway closes with Callum Reyes, who is in the spirits now.";
const KEEPS =
  "In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in the spirits while Spirit Guardians is held, with their Speed halved, and makes a Wisdom saving throw as each of their turns ends there, for the spell's damage or half of it on a success. Whoever is not pressed is spared. The spirits move with their caster: an enemy who comes at the caster or at somebody in the spirits with a blow by hand, and an enemy the caster walks up to, makes the saving throw at once and stands in the spirits too, once in a turn at most. Getting out takes 15 feet of movement.";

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
/** The saving throws somebody's turns ended with in the spirits, those made on the way in, the lines that began a way in, and somebody's blows. */
const endsOf = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.check?.personId === who && d.label === ENDS);
const cameIn = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.check?.personId === who && d.label === COMES);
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
 * Walter Brask acts first, and his spirits are cast around Sam before the screen opens. His spell save DC is 15
 * (8 + 3 + 4). Nobody makes a saving throw at the casting. Sam's Wisdom saving throw is 12 and fails: 9 Radiant
 * damage. Sarah's is 15 (12 + 3) and succeeds: 4.
 */
async function haunted(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(
    page,
    request,
    {
      sam: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [dagger] },
      sarah: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, cha: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("cha", [0, 0, 2], [SG]) },
      callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "walter",
  );
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: SG, targets: [at.sam] } }));
  const made = diceOf(cast).at(-1)!;
  expect(made.cast!.results.every((r) => r.save === undefined)).toBe(true);
  expect(made.gives).toMatchObject([
    { what: "within", personId: at.sam, by: at.walter, source: SG, out: 15, flat: true, around: true, enters: { ability: "wis", dc: 15, when: "end", once: true, hurts: { count: 3, sides: 8, kind: "Radiant", half: true } } },
    { what: "speed", personId: at.sam, by: at.walter, source: SG, amount: -15 },
    { what: "emanates", personId: at.walter, by: at.walter, source: SG, out: 20, flat: true, around: true },
  ]);
  expect(made.cast!.own).toContain("Sam Calloway stands in the spirits: a Wisdom saving throw as each of their turns ends there.");
  expect(made.cast!.own).toContain("Their Speed is halved there.");
  expect(hpOf(cast, at.sam)).toBe(80);
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the screen offers Sam the way out. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("in the spirits");
  await expect(card(page, "Walter Brask")).toContainText("spirits around them");
  await expect(card(page, "Sarah")).not.toContainText("in the spirits");
  const out = button(page, "Leave the spirits");
  await expect(out).toBeEnabled();
  // The spirits are no Difficult Terrain: a foot for a foot, and half of Sam's 30 feet are just enough.
  await expect(out).toHaveAttribute("title", "15 feet of movement");
  await looked();

  // From inside them Sam strikes their caster without getting out, and nothing takes him anywhere.
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => blows(await stateOf(request, at), at.sam).length, { timeout: 15_000 }).toBe(1);
  expect(wentIn(await stateOf(request, at))).toHaveLength(0);

  // His turn ends in the spirits: the saving throw, 12 against 15, and its 9 Radiant damage in one line.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await expect(checks(page).filter({ hasText: ENDS })).toHaveCount(1);
  const ended = await stateOf(request, at);
  expect(endsOf(ended, at.sam)).toHaveLength(1);
  expect(endsOf(ended, at.sam)[0]!.check).toMatchObject({ kind: "save", ability: "wis", dc: 15, success: false, due: { by: at.walter, source: SG } });
  expect(endsOf(ended, at.sam)[0]!.total).toBe(12);
  expect(endsOf(ended, at.sam)[0]!.book).toMatchObject({ type: "damage", personId: at.sam, amount: 9, kind: "Radiant", taken: 9, from: SG });
  expect(endsOf(ended, at.sam)[0]!.check!.because).toContain("Spirit Guardians: 3d8 Radiant damage, 3 + 3 + 3 = 9.");
  expect(hpOf(ended, at.sam)).toBe(71);

  // Sarah walks up to strike Walter Brask: 15 feet in, the saving throw at once (15 against 15, half the damage),
  // and then her blow.
  await press(card(page, "Walter Brask"));
  await expect(lines(page).filter({ hasText: SARAH_IN })).toHaveCount(1, { timeout: 15_000 });
  await expect(checks(page).filter({ hasText: COMES })).toHaveCount(1);
  await expect(card(page, "Sarah")).toContainText("in the spirits");
  const went = await stateOf(request, at);
  expect(cameIn(went, at.sarah)).toHaveLength(1);
  expect(cameIn(went, at.sarah)[0]!.check).toMatchObject({ kind: "save", ability: "wis", dc: 15, success: true, dealer: at.walter });
  expect(cameIn(went, at.sarah)[0]!.book).toMatchObject({ type: "damage", personId: at.sarah, amount: 4, kind: "Radiant", from: SG });
  expect(blows(went, at.sarah)).toHaveLength(1);
  expect(hpOf(went, at.sarah)).toBe(76);
  expect(wentIn(went)[0]!.spends).toEqual({ personId: at.sarah, costs: [], feet: 15 });
  // Once per turn: her turn ends in the spirits with no second saving throw.
  await press(button(page, "End turn"));

  // Callum Reyes and Walter Brask are the app's, and the fight comes round to Sam, who stands in the spirits still.
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  const round = await stateOf(request, at);
  expect(endsOf(round, at.sarah)).toHaveLength(0);
  expect(round.rulebook!.casting!.find((c) => c.personId === at.walter)!.holding).toBe(SG);
  await expect(card(page, "Sam Calloway")).toContainText("in the spirits");

  // Sam gets out for all 15 feet his halved Speed gives him, and outside the spirits his turn ends with no saving throw.
  await press(out);
  await expect(lines(page).filter({ hasText: SAM_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("in the spirits");
  const left = diceOf(await stateOf(request, at));
  expect(left.findLast((d) => d.lifts?.some((l) => l.personId === at.sam))!.lifts).toEqual([{ personId: at.sam, by: at.walter, source: SG }]);
  // He struck Walter Brask a round ago and walks out of his reach: the way out begins with its feet, Walter Brask may
  // strike as he goes, and then he is out.
  expect(left.filter((d) => d.spends?.personId === at.sam && d.spends.feet === 15)).toHaveLength(1);
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  expect(endsOf(await stateOf(request, at), at.sam)).toHaveLength(1);
}

test("whoever Spirit Guardians is cast around stands in the spirits with half their Speed: the saving throw and its damage as a turn ends there, on the way in, and 15 feet to get out", async ({ page, request }) => {
  const at = await haunted(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await haunted(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const box = (await button(page, "Leave the spirits").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("their caster's own side is spared, and an enemy the caster walks up to is in the spirits from then on, with the saving throw before the blow", async ({ page, request }) => {
  // Sam acts first, with a spell save DC of 14 (8 + 3 + 3). Nobody adds anything to a Wisdom saving throw: 12 fails.
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("wis", [0, 0, 2], [SG]) },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
      walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
      callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "sam",
  );
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Spirit Guardians before it is cast.
  await button(page, "Cast").click();
  await spell(page, SG).click();
  await expect(screen(page).locator("[data-cast-keeps]")).toContainText(KEEPS);
  await card(page, "Walter Brask").click();
  await button(page, "Cast Spirit Guardians").click();
  await expect(card(page, "Walter Brask")).toContainText("in the spirits", { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toContainText("spirits around them");
  await expect(lines(page).filter({ hasText: "Walter Brask stands in the spirits: a Wisdom saving throw as each of their turns ends there." })).toHaveCount(1);
  const cast = await stateOf(request, at);
  // Nothing is rolled at the casting.
  expect(hpOf(cast, at.walter)).toBe(80);
  expect(diceOf(cast).at(-1)!.cast!.results.every((r) => r.save === undefined)).toBe(true);
  expect(cast.rulebook!.casting!.find((c) => c.personId === at.sam)!.slots).toMatchObject([{ level: 3, left: 1, of: 2 }]);

  // Sarah is of Sam's side: she walks up to Walter Brask for nothing, and stands in no spirits.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await card(page, "Walter Brask").click();
  await expect.poll(async () => blows(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(1);
  expect(wentIn(await stateOf(request, at))).toHaveLength(0);
  await expect(card(page, "Sarah")).not.toContainText("in the spirits");

  // Walter Brask's turn is the app's: he strikes from where he stands, and his turn ends in the spirits for 9.
  // Callum Reyes, outside them, goes for somebody he reaches without going in. The fight comes round to Sam.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  const round = await stateOf(request, at);
  expect(endsOf(round, at.walter)).toHaveLength(1);
  expect(endsOf(round, at.walter)[0]!.check).toMatchObject({ kind: "save", ability: "wis", dc: 14, success: false, due: { by: at.sam, source: SG } });
  expect(endsOf(round, at.walter)[0]!.book).toMatchObject({ type: "damage", amount: 9, taken: 9, from: SG });
  expect(cameIn(round, at.callum)).toHaveLength(0);
  expect(round.rulebook!.casting!.find((c) => c.personId === at.sam)!.holding).toBe(SG);
  await expect(card(page, "Callum Reyes")).not.toContainText("in the spirits");
  const before = hpOf(round, at.callum);

  // Sam walks up to Callum Reyes: the spirits come with him, Callum Reyes makes the saving throw at once, and then
  // Sam's blow lands.
  await card(page, "Callum Reyes").click();
  await expect(lines(page).filter({ hasText: OVER })).toHaveCount(1, { timeout: 15_000 });
  await expect(checks(page).filter({ hasText: COMES })).toHaveCount(1);
  await expect(card(page, "Callum Reyes")).toContainText("in the spirits");
  const over = await stateOf(request, at);
  const [told, saved, blow] = diceOf(over).slice(-3);
  expect(told!.tell).toMatchObject({ says: OVER, into: { personId: at.callum, by: at.sam, source: SG } });
  expect(saved!.check).toMatchObject({ personId: at.callum, kind: "save", ability: "wis", dc: 14, success: false, dealer: at.sam });
  expect(saved!.book).toMatchObject({ type: "damage", personId: at.callum, amount: 9, kind: "Radiant", from: SG });
  expect(blow!.attack).toMatchObject({ personId: at.sam, targetId: at.callum, hit: true });
  // 9 from the spirits and 5 from the dagger.
  expect(hpOf(over, at.callum)).toBe(before - 14);
});

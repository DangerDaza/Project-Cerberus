import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Web, and whoever stands in it (docs/rulebook.md R107). Walter Brask's webs go up around Sam and Sarah. Nobody makes
// a saving throw at the casting: each makes it as their own turn begins there. Sam fails his and is held, breaks free
// with his action and walks out for 20 feet. Sarah makes hers, cannot walk up to strike from inside, and is too slow
// to walk out: she runs out with the Dash action. Then the other way round: Sam's webs around Walter Brask, whom the
// app plays, and he strains free and gets out by himself. At a desk and on a phone.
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

const SAM_OUT = "Sam Calloway gets out of the webs: 20 feet of movement, since every foot there costs 1 extra.";
const SARAH_OUT = "Sarah gets out of the webs with the Dash action: 20 feet of movement, since every foot there costs 1 extra.";
const WALK_FIRST = 'Sarah stands in the webs, and Walter Brask is not within their reach. Get out first ("Leave the webs", 20 feet of movement)';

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
/** The saving throws somebody's turns began with. */
const begins = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.began && d.check?.personId === who);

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
 * Walter Brask acts first, and his Web is cast around Sam and Sarah before the screen opens. His spell save DC is 15
 * (8 + 3 + 4). Sam adds nothing to a Dexterity saving throw: 12 fails. His Strength (Athletics) check is 17
 * (12 + 2 + 3, he is proficient) and breaks him free. Sarah's Dexterity saving throw is 15 (12 + 3) and succeeds, and
 * her Speed is 15: fewer feet than the 20 the way out takes.
 */
async function webbed(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, str: 14 }, proficiency: 3, skills: ["athletics"], vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 4 }, attacks: [dagger] },
      sarah: { scores: { ...SCORES, dex: 16 }, proficiency: 3, vitals: { ...vitals, speed: 15, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, cha: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("cha", [1, 1], ["Web"]) },
    },
    "walter",
  );
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: "Web", targets: [at.sam, at.sarah] } }));
  const made = diceOf(cast).at(-1)!;
  // Nobody makes a saving throw at the casting: they stand in the webs, and that is all.
  expect(made.cast!.results.map((r) => r.save)).toEqual([undefined, undefined]);
  expect(made.gives).toMatchObject([
    { what: "within", personId: at.sam, by: at.walter, source: "Web", out: 20, enters: { ability: "dex", dc: 15 } },
    { what: "within", personId: at.sarah, by: at.walter, source: "Web", out: 20, enters: { ability: "dex", dc: 15 } },
  ]);
  expect(made.cast!.own).toContain("Sam Calloway and Sarah stand in the webs: a Dexterity saving throw as each of their turns begins there.");
  // Sam's turn begins in the webs: 12 against 15, and the webs hold him.
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  const began = diceOf(next).at(-1)!;
  expect(began.began).toBe(true);
  expect(began.check).toMatchObject({ personId: at.sam, kind: "save", ability: "dex", dc: 15, dice: [12], success: false });
  expect(began.gives).toMatchObject([{ what: "restrained", personId: at.sam, by: at.walter, source: "Web", breaks: 15 }]);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the screen offers Sam his way out. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("in the webs");
  await expect(card(page, "Sam Calloway")).toContainText("restrained");
  await expect(card(page, "Sarah")).toContainText("in the webs");
  await expect(card(page, "Sarah")).not.toContainText("restrained");
  await expect(checks(page).filter({ hasText: "Web, as their turn begins in the webs" })).toHaveCount(1);
  await expect(checks(page).filter({ hasText: "Sam Calloway is Restrained in the webs, until an action and a Strength (Athletics) check breaks them free." })).toHaveCount(1);

  // Held, he goes nowhere: the way out waits for the check that breaks him free.
  const free = button(page, "Break free of Web");
  const out = button(page, "Leave the webs");
  await expect(free).toHaveAttribute("title", "Their action: a Strength (Athletics) check against 15");
  await expect(out).toBeDisabled();
  await expect(out).toHaveAttribute("title", "They cannot move now");

  // His action: 17 against 15. He is free of the hold, and stands in the webs still.
  await press(free);
  await expect(lines(page).filter({ hasText: "Sam Calloway strains to break free of Web." })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("restrained");
  await expect(card(page, "Sam Calloway")).toContainText("in the webs");
  await expect(free).toHaveCount(0);
  const broke = diceOf(await stateOf(request, at)).at(-1)!;
  expect(broke.use!.saves![0]).toMatchObject({ ability: "str", skill: "athletics", dc: 15, dice: [12], bonus: 5, success: true });
  expect(broke.lifts).toEqual([{ personId: at.sam, what: "restrained", by: at.walter, source: "Web" }]);

  // The way out: 20 of his 30 feet.
  await expect(out).toBeEnabled();
  await expect(out).toHaveAttribute("title", "20 feet of movement: every foot there costs 1 extra");
  await looked();
  await press(out);
  await expect(lines(page).filter({ hasText: SAM_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("in the webs");
  await expect(out).toHaveCount(0);
  const walked = diceOf(await stateOf(request, at)).at(-1)!;
  expect(walked.tell).toMatchObject({ says: SAM_OUT, out: { personId: at.sam, by: at.walter, source: "Web" } });
  expect(walked.spends).toEqual({ personId: at.sam, costs: [], feet: 20 });
  expect(walked.lifts).toEqual([{ personId: at.sam, by: at.walter, source: "Web" }]);

  // Sarah's turn begins there: 15 against 15. Nothing holds her, and she stands in the webs.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  const hers = begins(await stateOf(request, at), at.sarah);
  expect(hers).toHaveLength(1);
  expect(hers[0]!.check).toMatchObject({ kind: "save", ability: "dex", dc: 15, dice: [12], success: true });
  expect(hers[0]!.gives ?? []).toEqual([]);
  await expect(card(page, "Sarah")).toContainText("in the webs");
  await expect(card(page, "Sarah")).not.toContainText("restrained");
  await expect(checks(page).filter({ hasText: "Nothing holds Sarah, who stands in the webs still." })).toHaveCount(1);
  await expect(free).toHaveCount(0);

  // From inside nobody walks up to strike: a press on Walter Brask's card is a blow with what is in hand, and the
  // screen says why it is refused.
  await press(card(page, "Walter Brask"));
  await expect(page.getByText(WALK_FIRST, { exact: false })).toBeVisible({ timeout: 15_000 });
  const refused = await request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.sarah, targetId: at.walter, attack: "Dagger" } });
  expect(refused.status()).toBe(409);
  expect(JSON.stringify(await refused.json())).toContain("Sarah stands in the webs, and Walter Brask is not within their reach.");
  expect(diceOf(await stateOf(request, at)).some((d) => d.attack)).toBe(false);

  // Her Speed is 15 and the way out takes 20: the screen offers it with the Dash action.
  const run = button(page, "Dash out of the webs");
  await expect(run).toBeEnabled();
  await expect(run).toHaveAttribute("title", "The Dash action and 20 feet of movement: every foot there costs 1 extra");
  await expect(out).toHaveCount(0);
  await press(run);
  await expect(lines(page).filter({ hasText: SARAH_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sarah")).not.toContainText("in the webs");
  await expect(run).toHaveCount(0);
  const ran = diceOf(await stateOf(request, at)).at(-1)!;
  expect(ran.tell).toMatchObject({ says: SARAH_OUT, out: { personId: at.sarah, by: at.walter, source: "Web" } });
  expect(ran.spends).toMatchObject({ personId: at.sarah, costs: ["action"], feet: 20, dash: true });

  // Walter Brask's turn is the app's, and Sam's begins outside the webs: no saving throw for him again.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
  const round = await stateOf(request, at);
  expect(begins(round, at.sam)).toHaveLength(1);
  expect(round.rulebook!.casting!.find((c) => c.personId === at.walter)!.holding).toBe("Web");
  await expect(button(page, "Leave the webs")).toHaveCount(0);
}

test("whoever stands in the webs makes the saving throw as their turn begins, breaks free and is offered the way out", async ({ page, request }) => {
  const at = await webbed(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await webbed(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const box = (await button(page, "Leave the webs").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("an enemy the app plays makes the saving throw as his turn begins in the webs, strains free and gets out", async ({ page, request }) => {
  // Sam acts first, with a spell save DC of 14 (8 + 3 + 3). Walter Brask adds nothing to a Dexterity saving throw: 12
  // fails. His Strength (Athletics) check is 14 (12 + 2) and breaks him free. He has a Dagger and nothing that
  // reaches farther.
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [4, 2], ["Web"]) },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, str: 14 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
    },
    "sam",
  );
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Web before it is cast.
  await button(page, "Cast").click();
  await spell(page, "Web").click();
  await expect(screen(page).locator("[data-cast-keeps]")).toContainText(
    "In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in the webs while Web is held, and makes a Dexterity saving throw as each of their turns begins there. On a failed one they are Restrained while they are there, until an action and a Strength (Athletics) check against the caster's spell save DC breaks them free. Getting out takes 20 feet of movement.",
  );
  await card(page, "Walter Brask").click();
  await button(page, "Cast Web").click();
  await expect(card(page, "Walter Brask")).toContainText("in the webs", { timeout: 15_000 });
  await expect(card(page, "Walter Brask")).not.toContainText("restrained");
  const made = diceOf(await stateOf(request, at)).at(-1)!;
  expect(made.cast!.results.map((r) => r.save)).toEqual([undefined]);
  expect(made.cast!.own).toContain("Walter Brask stands in the webs: a Dexterity saving throw as each of their turns begins there.");

  // His turn begins there: 12 against 14, and the webs hold him. Nobody is within his reach, so his action goes to
  // the check: 14 against 14. Free again, he gets out with his feet, and has no action left to strike with.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  const first = await stateOf(request, at);
  const his = begins(first, at.walter);
  expect(his).toHaveLength(1);
  expect(his[0]!.check).toMatchObject({ kind: "save", ability: "dex", dc: 14, dice: [12], success: false });
  expect(his[0]!.gives).toMatchObject([{ what: "restrained", personId: at.walter, by: at.sam, source: "Web", breaks: 14 }]);
  const strained = diceOf(first).findLast((d) => d.use?.personId === at.walter)!;
  expect(strained.use).toMatchObject({ action: "break-free" });
  expect(strained.use!.saves![0]).toMatchObject({ ability: "str", skill: "athletics", dc: 14, dice: [12], bonus: 2, success: true });
  const went = diceOf(first).filter((d) => d.tell?.out);
  expect(went).toHaveLength(1);
  expect(went[0]!.tell).toMatchObject({ says: "Walter Brask gets out of the webs: 20 feet of movement, since every foot there costs 1 extra.", out: { personId: at.walter, by: at.sam, source: "Web" } });
  expect(diceOf(first).some((d) => d.attack?.personId === at.walter)).toBe(false);
  await expect(checks(page).filter({ hasText: "Web, as their turn begins in the webs" })).toHaveCount(1);
  await expect(lines(page).filter({ hasText: "Walter Brask strains to break free of Web." })).toHaveCount(1);
  await expect(lines(page).filter({ hasText: "Walter Brask gets out of the webs: 20 feet of movement, since every foot there costs 1 extra." })).toHaveCount(1);
  await expect(card(page, "Walter Brask")).not.toContainText("in the webs");
  await expect(card(page, "Walter Brask")).not.toContainText("restrained");

  // Out of the webs, his next turn begins with no saving throw, and he walks up and strikes.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  const second = await stateOf(request, at);
  expect(begins(second, at.walter)).toHaveLength(1);
  expect(diceOf(second).some((d) => d.attack?.personId === at.walter)).toBe(true);
  expect(second.rulebook!.casting!.find((c) => c.personId === at.sam)!.holding).toBe("Web");
});

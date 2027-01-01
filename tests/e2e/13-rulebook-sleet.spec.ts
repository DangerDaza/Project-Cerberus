import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Sleet Storm (docs/rulebook.md R118). Walter Brask holds Shield of Faith. Sam's storm is cast from the screen around
// him: nobody makes a saving throw at the casting. A round on Walter Brask's turn begins in the sleet with a Dexterity
// saving throw that fails: he falls, his spell ends with no saving throw of its own, and the app has him get out with
// the Dash action. Then the other way round: Sam's turn begins in Walter Brask's storm, and the screen offers "Dash
// out of the sleet". At a desk and on a phone.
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
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const SS = "Sleet Storm";
const SF = "Shield of Faith";
const KEEPS =
  "In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in the sleet while Sleet Storm is held, and makes a Dexterity saving throw as each of their turns begins there, as does whoever goes in after them. On a failed one they are Prone until their next turn begins, and a spell they are concentrating on ends. Getting out takes 40 feet of movement, since every foot there costs 1 extra. Nobody sees who stands in the sleet, and whoever stands in it sees nobody: an attack roll has Disadvantage against a target its maker cannot see and Advantage against one who cannot see its maker, and nobody makes an Opportunity Attack at somebody they cannot see. Blindsight sees there all the same.";
const STANDS = "Walter Brask stands in the sleet while Sleet Storm is held: a Dexterity saving throw against 14 as each of their turns begins there (a failed one ends their Concentration), and 40 feet of movement to get out. Nobody sees them there, and they see nobody.";
const DROPS = "Walter Brask was concentrating on Shield of Faith: a failed saving throw in the sleet ends it.";
const WALTER_OUT = "Walter Brask gets out of the sleet with the Dash action: 40 feet of movement, since every foot there costs 1 extra.";
const SAM_OUT = "Sam Calloway gets out of the sleet with the Dash action: 40 feet of movement, since every foot there costs 1 extra.";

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
/** The saving throws somebody's turns began with in the sleet. */
const beginsOf = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.began && d.check?.personId === who);
const holdingOf = (state: PlayState, who: number): string => state.rulebook!.casting!.find((c) => c.personId === who)?.holding ?? "";

/** A story with Sarah, Walter Brask and Callum Reyes in its scene and a fight begun: Walter Brask acts first, then Sam, Sarah and Callum Reyes. */
async function begin(page: Page, request: APIRequestContext, sheets: { sam: object; walter: object }): Promise<At> {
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
  const all = {
    sam: sheets.sam,
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    walter: sheets.walter,
    callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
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

/** Walter Brask holds Shield of Faith, and it is Sam's turn: Sam has Sleet Storm, and a spell save DC of 14 (8 + 3 + 3). */
async function warded(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(page, request, {
    sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [dagger], casting: casting("int", [SS]) },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("wis", [SF]) },
  });
  await json(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: SF, targets: [at.walter] } }));
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  expect(holdingOf(next, at.walter)).toBe(SF);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked once the round has been played. */
async function storm(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Sleet Storm before it is cast.
  await press(button(page, "Cast"));
  await press(spell(page, SS));
  await expect(screen(page).locator("[data-cast-keeps]")).toHaveText(KEEPS);
  await press(card(page, "Walter Brask"));
  await press(button(page, "Cast Sleet Storm"));
  await expect(card(page, "Walter Brask")).toContainText("in the sleet", { timeout: 15_000 });
  await expect(card(page, "Walter Brask").locator(".fighter-given").filter({ hasText: "in the sleet" })).toHaveAttribute("title", STANDS);
  // Nobody made a saving throw at the casting, and his spell is his still.
  const made = await stateOf(request, at);
  expect(diceOf(made).at(-1)!.cast!.results.every((r) => r.save === undefined)).toBe(true);
  expect(diceOf(made).filter((d) => d.check)).toHaveLength(0);
  expect(holdingOf(made, at.walter)).toBe(SF);

  // Sarah passes, Callum Reyes plays, and Walter Brask's turn begins in the sleet: 12 against 14. He falls, and
  // Shield of Faith ends with no saving throw of its own. With nobody within reach he gets out with the Dash action.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 60_000 });
  const round = await stateOf(request, at);
  const [his] = beginsOf(round, at.walter);
  expect(his!.check).toMatchObject({ personId: at.walter, kind: "save", ability: "dex", dc: 14, success: false });
  expect(his!).toMatchObject({ rolled: 12, total: 12 });
  expect(his!.held).toMatchObject({ personId: at.walter, spell: SF, why: "fell", kept: false, dice: [] });
  expect(his!.check!.because).toEqual(expect.arrayContaining(["Walter Brask is Prone in the sleet.", DROPS]));
  expect(his!.gives).toEqual([expect.objectContaining({ what: "prone", personId: at.walter, until: "their-start" })]);
  expect(holdingOf(round, at.walter)).toBe("");
  // Only the one saving throw was made for him: none to keep the spell.
  expect(diceOf(round).filter((d) => d.check?.personId === at.walter)).toHaveLength(1);
  await expect(screen(page).getByText(DROPS)).toBeVisible();
  await expect(lines(page).filter({ hasText: WALTER_OUT })).toHaveCount(1);
  await expect(card(page, "Walter Brask")).not.toContainText("in the sleet");
  // The storm is Sam's still, with nobody in it.
  expect(holdingOf(round, at.sam)).toBe(SS);
  await looked();
}

test("Sleet Storm cast from the screen: a failed saving throw as a turn begins in it throws them down and ends their spell", async ({ page, request }) => {
  const at = await warded(page, request);
  await storm(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await warded(page, request);
  await storm(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const box = (await screen(page).getByText(DROPS).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("standing in somebody's storm, a turn begins with the saving throw, and the screen offers \"Dash out of the sleet\": 40 feet of movement", async ({ page, request }) => {
  // Walter Brask acts first, and his storm is cast around Sam before the screen opens: a spell save DC of 15 (8 + 3 + 4).
  const at = await begin(page, request, {
    sam: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [dagger] },
    walter: { scores: { ...SCORES, int: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("int", [SS]) },
  });
  await json(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: SS, targets: [at.sam] } }));
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  // Sam's turn began in the sleet: 12 against 15, and he is on the ground.
  const [mine] = beginsOf(next, at.sam);
  expect(mine!.check).toMatchObject({ personId: at.sam, ability: "dex", dc: 15, success: false });
  expect(mine!.check!.because).toContain("Sam Calloway is Prone in the sleet.");
  expect(mine!.held).toBeUndefined();

  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("in the sleet");
  // 40 feet are more than his 30: the way out takes the Dash action, and the button says so.
  await expect(button(page, "Leave the sleet")).toHaveCount(0);
  const out = button(page, "Dash out of the sleet");
  await expect(out).toHaveAttribute("title", "The Dash action and 40 feet of movement: every foot there costs 1 extra");
  await out.click();
  await expect(lines(page).filter({ hasText: SAM_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("in the sleet");
  const left = await stateOf(request, at);
  expect(diceOf(left).at(-1)!.lifts).toEqual([expect.objectContaining({ personId: at.sam, by: at.walter, source: SS })]);
  // The storm is Walter Brask's still.
  expect(holdingOf(left, at.walter)).toBe(SS);
});

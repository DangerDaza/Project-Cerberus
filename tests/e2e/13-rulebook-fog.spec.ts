import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// A Heavily Obscured area (docs/rulebook.md R116), with Fog Cloud. Sam's fog is cast from the screen around Walter
// Brask: nobody sees him there and he sees nobody, so Sarah's shot at him has Disadvantage and Advantage at once, which
// come to one die. Walter Brask, whom the app plays, walks out of it and strikes with a clean roll. Then the other way
// round: Walter Brask's fog around Sam and Sarah, a shot out of it, and "Leave the fog", after which a shot is a
// clean one. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
/** The rule book's lines on the screen, and what was told to the narrator or done at a command. */
const lines = (page: Page) => screen(page).locator(".book-line, [data-fight-told]");
const blowLine = (page: Page) => screen(page).locator("[data-attack]").last();

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const shortbow = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, slots: number[], spells: string[]) => ({ ability, level: 5, slots, pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const FC = "Fog Cloud";
const KEEPS =
  "Whoever it is cast around stands in the fog while Fog Cloud is held. Nobody sees who stands in the fog, and whoever stands in it sees nobody: an attack roll has Disadvantage against a target its maker cannot see and Advantage against one who cannot see its maker, and nobody makes an Opportunity Attack at somebody they cannot see. Blindsight sees there all the same. Getting out takes 20 feet of movement, and 20 more for each spell slot level above the spell's own.";
const HIDES = "The fog is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.";
const STANDS = "Walter Brask stands in the fog while Fog Cloud is held: 20 feet of movement to get out. Nobody sees them there, and they see nobody.";
const ONE_DIE = "Advantage and Disadvantage cancel: one die.";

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
const blows = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.attack?.personId === who);
/** The reasons under somebody's newest attack roll that speak of who sees whom. */
const unseen = (state: PlayState, who: number): string[] => (blows(state, who).at(-1)!.attack!.because ?? []).filter((b) => b.includes("cannot see"));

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

/** Sam acts first and has Fog Cloud; Sarah's first weapon is a Shortbow. */
async function caster(page: Page, request: APIRequestContext): Promise<At> {
  return begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [2], [FC]) },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [shortbow, dagger] },
      walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
      callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "sam",
  );
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked once the fog is up and Sarah has shot into it. */
async function hides(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Fog Cloud before it is cast: who stands in it, what that does, the way out.
  await press(button(page, "Cast"));
  await press(spell(page, FC));
  await expect(screen(page).locator("[data-cast-keeps]")).toHaveText(KEEPS);
  await press(card(page, "Walter Brask"));
  await press(button(page, "Cast Fog Cloud"));
  await expect(card(page, "Walter Brask")).toContainText("in the fog", { timeout: 15_000 });
  await expect(card(page, "Walter Brask").locator(".fighter-given").filter({ hasText: "in the fog" })).toHaveAttribute("title", STANDS);
  for (const name of ["Sam Calloway", "Sarah", "Callum Reyes"]) await expect(card(page, name)).not.toContainText("in the fog");
  // The casting rolls nothing; what the fog does is behind "Dice".
  const cast = screen(page).locator("[data-cast]").last();
  await press(cast.getByRole("button", { name: "Dice" }));
  await expect(cast.getByText(HIDES)).toBeVisible();
  await expect(cast.getByText(STANDS)).toBeVisible();
  const made = diceOf(await stateOf(request, at)).at(-1)!;
  expect(made.cast!.results.every((r) => r.save === undefined && r.attack === undefined)).toBe(true);
  expect(made.gives).toEqual([expect.objectContaining({ what: "within", personId: at.walter, by: at.sam, source: FC, out: 20, flat: true })]);
  expect(made.gives![0]).not.toHaveProperty("enters");

  // Sarah shoots into the fog. She cannot see him: Disadvantage. He cannot see her: Advantage. One die, a 12, and 16 hits.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(card(page, "Walter Brask"));
  await expect(blowLine(page)).toContainText("Sarah hits Walter Brask with Shortbow.", { timeout: 15_000 });
  await press(blowLine(page).getByRole("button", { name: "Dice" }));
  await expect(blowLine(page).getByText("Sarah cannot see Walter Brask in the fog: Disadvantage.")).toBeVisible();
  await expect(blowLine(page).getByText("Walter Brask cannot see Sarah from inside the fog: Advantage.")).toBeVisible();
  await expect(blowLine(page).getByText(ONE_DIE)).toBeVisible();
  const shot = await stateOf(request, at);
  expect(blows(shot, at.sarah)).toHaveLength(1);
  expect(blows(shot, at.sarah)[0]!.attack).toMatchObject({ targetId: at.walter, mode: "normal", hit: true });
  expect(blows(shot, at.sarah)[0]!).toMatchObject({ rolled: 12, total: 16 });
  expect(unseen(shot, at.sarah)).toEqual(["Sarah cannot see Walter Brask in the fog: Disadvantage.", "Walter Brask cannot see Sarah from inside the fog: Advantage."]);
  // She went nowhere: a shot does not take her into the fog.
  await expect(card(page, "Sarah")).not.toContainText("in the fog");
  await looked();

  // Walter Brask's turn is the app's. With nobody beside him in the fog he walks out of it, 20 feet, and his blow is
  // a clean one: he sees whom he strikes, and they see him. Callum Reyes never stood in it.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  await expect(lines(page).filter({ hasText: "Walter Brask gets out of the fog: 20 feet of movement." })).toHaveCount(1);
  await expect(card(page, "Walter Brask")).not.toContainText("in the fog");
  const round = await stateOf(request, at);
  expect(blows(round, at.walter)).toHaveLength(1);
  expect(unseen(round, at.walter)).toEqual([]);
  expect(blows(round, at.callum)).toHaveLength(1);
  expect(unseen(round, at.callum)).toEqual([]);
  // The fog is held still, with nobody in it.
  expect(round.rulebook!.casting!.find((c) => c.personId === at.sam)!.holding).toBe(FC);

  // Sam's own blow at him now is a clean one too.
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => blows(await stateOf(request, at), at.sam).length, { timeout: 15_000 }).toBe(1);
  expect(unseen(await stateOf(request, at), at.sam)).toEqual([]);
}

test("Fog Cloud cast from the screen hides whoever stands in it: a shot into the fog has Disadvantage and Advantage at once, and the app's fighter walks out of it", async ({ page, request }) => {
  const at = await caster(page, request);
  await hides(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await caster(page, request);
  await hides(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const box = (await blowLine(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("standing in somebody's fog, a shot out of it comes to one die too, and \"Leave the fog\" takes 20 feet: after it a shot is a clean one", async ({ page, request }) => {
  // Walter Brask acts first, and his fog is cast around Sam and Sarah before the screen opens.
  const at = await begin(
    page,
    request,
    {
      sam: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [shortbow, dagger] },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [shortbow, dagger] },
      walter: { scores: { ...SCORES, int: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("int", [2], [FC]) },
      callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "walter",
  );
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: FC, targets: [at.sam, at.sarah] } }));
  expect(diceOf(cast).at(-1)!.cast!.own).toContain(HIDES);
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  // No saving throw: the fog asks none.
  expect(diceOf(next).filter((d) => d.check)).toHaveLength(0);

  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("in the fog");
  await expect(card(page, "Sarah")).toContainText("in the fog");
  await expect(card(page, "Walter Brask")).not.toContainText("in the fog");
  const out = button(page, "Leave the fog");
  await expect(out).toBeEnabled();
  await expect(out).toHaveAttribute("title", "20 feet of movement");

  // Sam shoots out of the fog: he sees nobody from inside it, and nobody sees him in it.
  await card(page, "Walter Brask").click();
  await expect(blowLine(page)).toContainText("Sam Calloway hits Walter Brask with Shortbow.", { timeout: 15_000 });
  await blowLine(page).getByRole("button", { name: "Dice" }).click();
  await expect(blowLine(page).getByText("Sam Calloway cannot see Walter Brask from inside the fog: Disadvantage.")).toBeVisible();
  await expect(blowLine(page).getByText("Walter Brask cannot see Sam Calloway in the fog: Advantage.")).toBeVisible();
  await expect(blowLine(page).getByText(ONE_DIE)).toBeVisible();
  const his = blows(await stateOf(request, at), at.sam)[0]!;
  expect(his.attack).toMatchObject({ mode: "normal", hit: true });
  expect(his).toMatchObject({ rolled: 12, total: 16 });

  // Sarah leaves it first: 20 feet of her 30, and her shot is a clean one.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await button(page, "Leave the fog").click();
  await expect(lines(page).filter({ hasText: "Sarah gets out of the fog: 20 feet of movement." })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sarah")).not.toContainText("in the fog");
  await expect(card(page, "Sam Calloway")).toContainText("in the fog");
  await card(page, "Walter Brask").click();
  await expect.poll(async () => blows(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(1);
  const hers = await stateOf(request, at);
  expect(unseen(hers, at.sarah)).toEqual([]);
  expect(blows(hers, at.sarah)[0]!.attack!.because ?? []).not.toContain(ONE_DIE);
  expect(diceOf(hers).filter((d) => d.spends?.personId === at.sarah && d.spends.feet === 20)).toHaveLength(1);
  // Nothing else of the fog was on her: the line lifts the spell from her whole.
  expect(diceOf(hers).findLast((d) => d.lifts?.some((l) => l.personId === at.sarah))!.lifts).toEqual([{ personId: at.sarah, by: at.walter, source: FC }]);
});

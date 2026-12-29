import { expect, test, type APIRequestContext, type APIResponse, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { choose, ensureConnected, finished, json, newStreet, openRoll } from "./helpers.ts";

// Enhance Ability (docs/rulebook.md R146). In a fight Sam casts it at Sarah from the fight's screen: the screen says
// what the app keeps, asks the ability, and her card says what she has. A Wisdom check of hers is rolled with
// Advantage from then on, and no other roll of hers. At a desk and on a phone. And outside a fight, from the form on
// the story's page: cast on Sam himself for Dexterity, the roll's own screen says the Advantage before the die is
// thrown, and the fight that begins after it rolls his Initiative with Advantage.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const keeps = (page: Page) => screen(page).locator("[data-cast-keeps]");
const choice = (page: Page) => screen(page).locator("[data-cast-choice]");
/** The rule book's lines on the screen. */
const lines = (page: Page) => screen(page).locator(".book-line");
const checks = (page: Page) => page.locator(".check-line");
function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const EA = "Enhance Ability";
const KEEPS =
  "The target has Advantage on ability checks with the ability chosen with the casting, for an hour at most, while Enhance Ability is held: the app rolls those checks with Advantage by itself, Initiative among them where the ability is Dexterity. Saving throws and attack rolls are no ability checks, and gain nothing.";
const why = (ability: string): string => `Enhance Ability: Advantage on ${ability} checks.`;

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
const castsOf = (state: PlayState, who: number, name: string): DiceRoll[] => diceOf(state).filter((d) => d.cast?.personId === who && d.cast.spell === name);
const slotsOf = (state: PlayState, who: number): number[] => state.rulebook!.casting!.find((c) => c.personId === who)!.slots.map((s) => s.left);
const holdingOf = (state: PlayState, who: number): string => state.rulebook!.casting!.find((c) => c.personId === who)?.holding ?? "";
/** Each of these answers the story as it stands after: the roll it made is the last of its dice lines. */
const made = async (answer: Promise<APIResponse>): Promise<DiceRoll> => diceOf(await json<PlayState>(await answer)).at(-1)!;
/** A roll of somebody's, made as the roll's own screen makes it. */
const roll = (request: APIRequestContext, at: At, who: number, kind: "check" | "save", ability: string): Promise<DiceRoll> =>
  made(request.post(`${storyOf(at)}/check`, { data: { personId: who, kind, ability, skill: "", dc: 10 } }));
const SIDES = (at: At) => [
  { personId: at.sam, side: "with", surprised: false },
  { personId: at.sarah, side: "with", surprised: false },
  { personId: at.walter, side: "against", surprised: false },
  { personId: at.callum, side: "against", surprised: false },
];

/** A story with Sarah, Walter Brask and Callum Reyes in its scene, and its page open. */
async function home(page: Page, request: APIRequestContext): Promise<At> {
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
    sam: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [dagger], casting: casting("wis", [EA]) },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger] },
    callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter", "callum"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  return at;
}

/** A fight begun in it. Walter Brask acts first and does nothing; then it is Sam's turn. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const at = await home(page, request);
  const begun = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "start", fighters: SIDES(at) } }));
  expect(begun.rulebook!.fight!.turn).toBe(at.walter);
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  // Before any of it, a Wisdom check of Sarah's is one d20.
  expect((await roll(request, at, at.sarah, "check", "wis")).check).toMatchObject({ mode: "normal", dice: [12] });
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the spell's words stand on the screen. */
async function enhance(page: Page, request: APIRequestContext, at: At, press: (at: Locator) => Promise<void>, looked: (parts: Locator[]) => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps before it is cast, and asks the ability: Constitution is none of the five.
  await press(button(page, "Cast"));
  await press(spell(page, EA));
  await expect(keeps(page)).toContainText(KEEPS);
  await expect(choice(page).locator("option")).toHaveText(["Choose the ability", "Strength", "Dexterity", "Intelligence", "Wisdom", "Charisma"]);
  await expect(button(page, `Cast ${EA}`)).toBeDisabled();
  await looked([keeps(page), choice(page), button(page, `Cast ${EA}`)]);
  await choice(page).selectOption("Wisdom");
  await press(card(page, "Sarah"));
  await press(button(page, `Cast ${EA}`));

  // With no roll, for a level 2 spell slot and Sam's Concentration, it is on her, and her card says so.
  await expect(lines(page).filter({ hasText: EA }).last()).toContainText("Sarah: now better Wisdom checks.", { timeout: 15_000 });
  await expect(card(page, "Sarah")).toContainText("better Wisdom checks");
  await expect(card(page, "Sam Calloway")).not.toContainText("better Wisdom checks");
  await looked([card(page, "Sarah")]);
  const after = await stateOf(request, at);
  const casts = castsOf(after, at.sam, EA);
  expect(casts).toHaveLength(1);
  expect(casts[0]!.cast).toMatchObject({ how: "slot", slot: 2 });
  expect(casts[0]!.gives).toMatchObject([{ what: "enhanced", personId: at.sarah, by: at.sam, ability: "wis", minutes: 60, spell: EA }]);
  expect(slotsOf(after, at.sam)).toEqual([4, 2, 2]);
  expect(holdingOf(after, at.sam)).toBe(EA);

  // A Wisdom check of hers is two d20s now, and says why. Her Strength check, her Wisdom saving throw and Sam's own
  // Wisdom check are one d20 as before.
  const wise = await roll(request, at, at.sarah, "check", "wis");
  expect(wise.check).toMatchObject({ mode: "advantage", dice: [12, 12] });
  expect(wise.check!.because).toContain(why("Wisdom"));
  expect((await roll(request, at, at.sarah, "check", "str")).check).toMatchObject({ mode: "normal", dice: [12] });
  expect((await roll(request, at, at.sarah, "save", "wis")).check).toMatchObject({ mode: "normal", dice: [12] });
  expect((await roll(request, at, at.sam, "check", "wis")).check).toMatchObject({ mode: "normal", dice: [12] });
}

test("Enhance Ability from the fight's screen: the ability is asked, and checks with it are rolled with Advantage", async ({ page, request }) => {
  const at = await begin(page, request);
  await enhance(page, request, at, (x) => x.click());
});

test("outside a fight the form asks the ability, the roll's screen says the Advantage before the die, and Initiative has it", async ({ page, request }) => {
  const at = await home(page, request);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  await choose(form, "Which spell", EA);
  await expect(form.locator("[data-cast-keeps]")).toContainText(KEEPS);
  await expect(form.locator("[data-cast-most]")).toHaveText("One creature.");
  // Nothing is cast until the ability is said.
  await expect(form.locator("[data-cast-choice] option")).toHaveText(["Choose one", "Strength", "Dexterity", "Intelligence", "Wisdom", "Charisma"]);
  await form.getByRole("group", { name: "Cast at" }).getByLabel("Sam Calloway").check();
  await expect(form.getByRole("button", { name: "Cast it" })).toBeDisabled();
  await form.locator("[data-cast-choice]").selectOption("Dexterity");
  await form.getByRole("button", { name: "Cast it" }).click();
  const line = page.locator("[data-cast]").last();
  await expect(line).toContainText("Sam Calloway: now better Dexterity checks.", { timeout: 15_000 });
  const after = await stateOf(request, at);
  expect(castsOf(after, at.sam, EA)[0]!.gives).toMatchObject([{ what: "enhanced", personId: at.sam, ability: "dex", minutes: 60, spell: EA }]);
  expect(slotsOf(after, at.sam)).toEqual([4, 2, 2]);
  expect(holdingOf(after, at.sam)).toBe(EA);

  // The roll's own screen says the Advantage before the die is thrown, for a Dexterity check and for no other roll.
  await page.reload();
  await finished(page);
  await openRoll(page);
  const check = page.getByRole("form", { name: "Roll a check" });
  const plan = check.locator("[data-check-plan]");
  await field(check, "Ability").selectOption("str");
  await expect(plan).toContainText("d20");
  await expect(plan).not.toContainText(EA);
  await field(check, "Ability").selectOption("dex");
  await expect(plan).toContainText("The higher of two d20");
  await expect(plan).toContainText(why("Dexterity"));
  await field(check, "What kind of roll").selectOption("save");
  await field(check, "Ability").selectOption("dex");
  await expect(plan).not.toContainText(EA);
  await field(check, "What kind of roll").selectOption("check");
  await field(check, "Ability").selectOption("dex");
  await expect(plan).toContainText(why("Dexterity"));
  await check.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(check).toBeHidden();
  await expect(checks(page).last()).toContainText(why("Dexterity"));
  const rolled = diceOf(await stateOf(request, at)).filter((d) => d.check?.personId === at.sam).at(-1)!;
  expect(rolled.check).toMatchObject({ kind: "check", ability: "dex", mode: "advantage", dice: [12, 12] });

  // Initiative is a Dexterity check: the fight that begins now rolls Sam's with Advantage, and nobody else's.
  const begun = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "start", fighters: SIDES(at) } }));
  const fighters = begun.rulebook!.fight!.fighters;
  const sams = fighters.find((f) => f.personId === at.sam)!;
  expect(sams.mode).toBe("advantage");
  expect(sams.because).toContain(why("Dexterity"));
  expect(fighters.filter((f) => f.personId !== at.sam).map((f) => f.mode)).toEqual(["normal", "normal", "normal"]);
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await enhance(page, request, at, (x) => x.tap(), async (parts) => {
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

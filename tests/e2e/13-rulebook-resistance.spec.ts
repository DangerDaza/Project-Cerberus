import { expect, test, type APIRequestContext, type APIResponse, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { choose, ensureConnected, finished, json, newStreet, openRoll } from "./helpers.ts";

// A spell's Resistance (docs/rulebook.md R122). A Poisoned card is on Sarah. Sam casts Protection from Poison at her
// from the fight's screen: the card goes, and Poison damage that follows does half. A round later Protection from
// Energy asks its damage type, and Fire damage does half as well. At a desk and on a phone. And outside a fight, from
// the form on the story's page: cast on Sam himself, the roll's own screen offers the tick for a saving throw against
// being Poisoned, and counts the Advantage.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const ends = (page: Page) => screen(page).locator("[data-cast-ends]");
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
const POISONED = { name: "Poisoned", rank: "body", must: "", cant: "Do anything that takes effort as well as they usually would", endsWhen: "The poison runs its course or is cured", changes: "", cause: "", target: "", how: "", strength: 2, seen: "open" };

const PP = "Protection from Poison";
const PE = "Protection from Energy";
const ENDS = "The app ends the Poisoned condition on whoever it is cast on: a card of that name is taken off them, and so is what a line of the fight left on them.";
const KEEPS = "The target has Resistance to Poison damage for an hour. The target has Advantage on saving throws to avoid or end the Poisoned condition for an hour.";
const ENERGY = "The target has Resistance to damage of the type chosen with the casting, for an hour at most, while Protection from Energy is held: the app halves that damage by itself.";
const BRACED = "Protection from Poison: Advantage on a saving throw to avoid or end the Poisoned condition.";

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
/** The cards a screen may see on somebody, by name. */
const cardsOf = async (request: APIRequestContext, at: At, who: number): Promise<string[]> =>
  (await json<{ conditions: { personId: number; name: string }[] }>(await request.get(`/api/worlds/${at.worldId}/conditions`))).conditions.filter((c) => c.personId === who).map((c) => c.name);
/** Each of these answers the story as it stands after: the roll it made is the last of its dice lines. */
const made = async (answer: Promise<APIResponse>): Promise<DiceRoll> => diceOf(await json<PlayState>(await answer)).at(-1)!;
/** Damage dealt by hand, as a trap or a breath would deal it. */
const hurt = (request: APIRequestContext, at: At, who: number, amount: number, kind: string): Promise<DiceRoll> => made(request.post(`${storyOf(at)}/book/hp`, { data: { personId: who, action: "damage", amount, kind } }));

/** A story with Sarah, Walter Brask and Callum Reyes in its scene, a Poisoned card on Sarah, and its page open. */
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
    sam: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [dagger], casting: casting("wis", [PP, PE]) },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger] },
    callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter", "callum"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await json(await request.post(`/api/worlds/${at.worldId}/people/${at.sarah}/conditions`, { data: { ...POISONED, storyId: at.storyId } }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  return at;
}

/** A fight begun in it. Walter Brask acts first and does nothing; then it is Sam's turn. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const at = await home(page, request);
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
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  // Before any of it, Poison damage is taken whole.
  expect((await hurt(request, at, at.sarah, 7, "Poison")).book).toMatchObject({ taken: 7, because: [] });
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while each spell's words stand on the screen. */
async function protect(page: Page, request: APIRequestContext, at: At, press: (at: Locator) => Promise<void>, looked: (parts: Locator[]) => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app ends and keeps before it is cast. There is nothing to choose, and somebody to name.
  await press(button(page, "Cast"));
  await press(spell(page, PP));
  await expect(ends(page)).toHaveText(ENDS);
  await expect(keeps(page)).toContainText(KEEPS);
  await expect(choice(page)).toHaveCount(0);
  await expect(button(page, `Cast ${PP}`)).toBeDisabled();
  await looked([ends(page), keeps(page), button(page, `Cast ${PP}`)]);
  await press(card(page, "Sarah"));
  await press(button(page, `Cast ${PP}`));

  // The card goes, with no roll and for a level 2 spell slot, and the Resistance and the Advantage are on her.
  await expect(lines(page).filter({ hasText: PP }).last()).toContainText("Sarah: no longer Poisoned, now resists Poison, better saves against Poisoned.", { timeout: 15_000 });
  await expect(card(page, "Sarah")).toContainText("resists Poison");
  await expect(card(page, "Sarah")).toContainText("better saves against Poisoned");
  const guarded = await stateOf(request, at);
  const first = castsOf(guarded, at.sam, PP);
  expect(first).toHaveLength(1);
  expect(first[0]!.cast).toMatchObject({ how: "slot", slot: 2, results: [{ targetId: at.sarah, ended: { what: "poisoned" } }], own: ["The Poisoned card is taken off Sarah."] });
  expect(first[0]!.gives).toMatchObject([
    { what: "resists", personId: at.sarah, kinds: ["Poison"], minutes: 60 },
    { what: "braced", personId: at.sarah, against: "poisoned", minutes: 60 },
  ]);
  expect(slotsOf(guarded, at.sam)).toEqual([4, 2, 2]);
  expect(holdingOf(guarded, at.sam)).toBe("");
  expect(await cardsOf(request, at, at.sarah)).toEqual([]);
  // Poison damage does half now, rounded down; Fire damage does not yet.
  expect((await hurt(request, at, at.sarah, 7, "Poison")).book).toMatchObject({ taken: 3, because: ["Resists Poison damage: halved."] });
  expect((await hurt(request, at, at.sarah, 9, "Fire")).book).toMatchObject({ taken: 9, because: [] });

  // A round on, Protection from Energy: its damage type is asked with the casting.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 60_000 });
  await press(button(page, "Cast"));
  await press(spell(page, PE));
  await expect(keeps(page)).toContainText(ENERGY);
  await expect(ends(page)).toHaveCount(0);
  await expect(choice(page).locator("option")).toHaveText(["Choose the damage type", "Acid", "Cold", "Fire", "Lightning", "Thunder"]);
  await expect(button(page, `Cast ${PE}`)).toBeDisabled();
  await looked([keeps(page), choice(page), button(page, `Cast ${PE}`)]);
  await choice(page).selectOption("Fire");
  await press(card(page, "Sarah"));
  await press(button(page, `Cast ${PE}`));
  await expect(lines(page).filter({ hasText: PE }).last()).toContainText("Sarah: now resists Fire.", { timeout: 15_000 });
  await expect(card(page, "Sarah")).toContainText("resists Fire");
  const both = await stateOf(request, at);
  const second = castsOf(both, at.sam, PE);
  expect(second).toHaveLength(1);
  expect(second[0]!.gives).toMatchObject([{ what: "resists", personId: at.sarah, kinds: ["Fire"], minutes: 60, spell: PE }]);
  expect(slotsOf(both, at.sam)).toEqual([4, 2, 1]);
  expect(holdingOf(both, at.sam)).toBe(PE);
  // Both are on her: Fire and Poison damage do half, and Cold damage does all of it.
  expect((await hurt(request, at, at.sarah, 9, "Fire")).book).toMatchObject({ taken: 4, because: ["Resists Fire damage: halved."] });
  expect((await hurt(request, at, at.sarah, 7, "Poison")).book).toMatchObject({ taken: 3 });
  expect((await hurt(request, at, at.sarah, 9, "Cold")).book).toMatchObject({ taken: 9, because: [] });
}

test("Protection from Poison and Protection from Energy from the screen: the card goes, and the damage that follows does half", async ({ page, request }) => {
  const at = await begin(page, request);
  await protect(page, request, at, (x) => x.click());
});

test("outside a fight the form says what the app ends and keeps, and the roll's screen counts the Advantage against being Poisoned", async ({ page, request }) => {
  const at = await home(page, request);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  await choose(form, "Which spell", PP);
  await expect(form.locator("[data-cast-ends]")).toHaveText(ENDS);
  await expect(form.locator("[data-cast-keeps]")).toContainText(KEEPS);
  await expect(form.locator("[data-cast-most]")).toHaveText("One creature.");
  await expect(form.locator("[data-cast-choice]")).toHaveCount(0);
  // "You touch a creature": nobody is ticked yet, and the button waits. The caster can be the one.
  await expect(form.getByRole("button", { name: "Cast it" })).toBeDisabled();
  await form.getByRole("group", { name: "Cast at" }).getByLabel("Sam Calloway").check();
  await form.getByRole("button", { name: "Cast it" }).click();
  // He was not Poisoned: the line says only what the spell left on him.
  const line = page.locator("[data-cast]").last();
  await expect(line).toContainText("Sam Calloway: now resists Poison, better saves against Poisoned.", { timeout: 15_000 });
  await expect(line).not.toContainText("no longer");
  const guarded = await stateOf(request, at);
  expect(castsOf(guarded, at.sam, PP)[0]!.cast!.results).toEqual([{ targetId: at.sam, target: "Sam Calloway", damage: [] }]);
  expect(slotsOf(guarded, at.sam)).toEqual([4, 2, 2]);
  // Sarah's card is hers still: the spell was not cast on her.
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Poisoned"]);
  expect((await hurt(request, at, at.sam, 7, "Poison")).book).toMatchObject({ taken: 3, because: ["Resists Poison damage: halved."] });

  // The roll's own screen offers the tick for a saving throw, and says the Advantage before the die is thrown.
  await page.reload();
  await finished(page);
  await openRoll(page);
  const check = page.getByRole("form", { name: "Roll a check" });
  const plan = check.locator("[data-check-plan]");
  await expect(check.locator('[data-check-against="poisoned"]')).toHaveCount(0);
  await field(check, "What kind of roll").selectOption("save");
  await field(check, "Ability").selectOption("con");
  const tick = check.locator('[data-check-against="poisoned"]');
  await expect(tick).not.toBeChecked();
  await expect(check).toContainText("This is a saving throw to avoid or end the Poisoned condition (Protection from Poison)");
  await expect(plan).not.toContainText("Protection from Poison");
  await tick.check();
  await expect(plan).toContainText(BRACED);
  await check.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(check).toBeHidden();
  await expect(checks(page).last()).toContainText(BRACED);
  const rolled = diceOf(await stateOf(request, at)).filter((d) => d.check?.personId === at.sam).at(-1)!;
  expect(rolled.check).toMatchObject({ kind: "save", ability: "con", mode: "advantage", against: ["poisoned"] });
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await protect(page, request, at, (x) => x.tap(), async (parts) => {
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

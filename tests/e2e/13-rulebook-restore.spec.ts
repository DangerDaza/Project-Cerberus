import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { choose, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Lesser Restoration (docs/rulebook.md R121). Walter Brask's Hold Person has hold of Sarah, and a Poisoned card is on
// her as well. Sam casts Lesser Restoration at her from the screen: with two of its conditions on her the app asks
// which, and spends nothing until it is said. Named, the hold goes and she acts again; a round later the same spell,
// with nothing said, ends the one that is left and takes the card off her. At a desk and on a phone. And outside a
// fight, from the form on the story's page.
//
// The test server's d20 always comes up 12: Sarah's saving throw against Walter Brask's 15 fails.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const ends = (page: Page) => screen(page).locator("[data-cast-ends]");
const choice = (page: Page) => screen(page).locator("[data-cast-choice]");
/** The rule book's lines on the screen. */
const lines = (page: Page) => screen(page).locator(".book-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });
const POISONED = { name: "Poisoned", rank: "body", must: "", cant: "Do anything that takes effort as well as they usually would", endsWhen: "The poison runs its course or is cured", changes: "", cause: "", target: "", how: "", strength: 2, seen: "open" };

const LR = "Lesser Restoration";
const HP = "Hold Person";
const ENDS = "The app ends one condition on whoever it is cast on: Blinded, Deafened, Paralyzed or Poisoned. A card of that name is taken off them, and so is what a line of the fight left on them. With more than one of these on them, say which.";
const WHICH = "Sarah is Paralyzed and Poisoned: say which of them Lesser Restoration ends.";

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
    sam: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 4 }, attacks: [dagger], casting: casting("wis", [LR]) },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    walter: { scores: { ...SCORES, wis: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("wis", [HP]) },
    callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter", "callum"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await json(await request.post(`/api/worlds/${at.worldId}/people/${at.sarah}/conditions`, { data: { ...POISONED, storyId: at.storyId } }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  return at;
}

/**
 * A fight begun in it. Walter Brask acts first and casts Hold Person at Sarah, who fails its saving throw: with the
 * card, two of the spell's conditions are on her. Then it is Sam's turn.
 */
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
  const held = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: HP, targets: [at.sarah] } }));
  expect(diceOf(held).at(-1)!.gives).toMatchObject([{ what: "paralyzed", personId: at.sarah, source: HP }]);
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Poisoned"]);
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the question stands on the screen. */
async function restore(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sarah")).toContainText("paralyzed");

  // The screen says what the app ends with it before it is cast, and the condition need not be said.
  await press(button(page, "Cast"));
  await press(spell(page, LR));
  await expect(ends(page)).toHaveText(ENDS);
  await expect(choice(page).locator("option")).toHaveText(["The one they have", "Blinded", "Deafened", "Paralyzed", "Poisoned"]);
  await expect(button(page, `Cast ${LR}`)).toBeDisabled();
  await press(card(page, "Sarah"));

  // Two of its conditions are on her: the app asks which, and nothing is cast or spent.
  await press(button(page, `Cast ${LR}`));
  await expect(page.getByRole("alert").filter({ hasText: WHICH })).toBeVisible({ timeout: 15_000 });
  await looked();
  const asked = await stateOf(request, at);
  expect(castsOf(asked, at.sam, LR)).toEqual([]);
  expect(slotsOf(asked, at.sam)).toEqual([4, 3, 2]);

  // Named, the hold goes: no roll, a level 2 spell slot, and the card stays.
  await choice(page).selectOption("Paralyzed");
  await press(card(page, "Sarah"));
  await press(button(page, `Cast ${LR}`));
  await expect(card(page, "Sarah")).not.toContainText("paralyzed", { timeout: 15_000 });
  await expect(lines(page).filter({ hasText: LR }).last()).toContainText("Sarah: no longer Paralyzed.");
  const freed = await stateOf(request, at);
  const first = castsOf(freed, at.sam, LR);
  expect(first).toHaveLength(1);
  expect(first[0]!.cast).toMatchObject({ how: "slot", slot: 2, results: [{ targetId: at.sarah, ended: { what: "paralyzed" } }] });
  expect(first[0]!.lifts).toEqual([{ personId: at.sarah, what: "paralyzed" }]);
  expect(first[0]!.spends).toEqual({ personId: at.sam, costs: ["bonus", "slot"] });
  expect(slotsOf(freed, at.sam)).toEqual([4, 2, 2]);
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Poisoned"]);
  // Hold Person is Walter Brask's still, on nobody.
  expect(holdingOf(freed, at.walter)).toBe(HP);

  // Sarah's turn: she is held no longer, and strikes.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(button(page, "Attack"));
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => diceOf(await stateOf(request, at)).filter((d) => d.attack?.personId === at.sarah).length, { timeout: 15_000 }).toBe(1);
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 60_000 });

  // A round later, with nothing said: the one condition of the four that is left on her ends, and its card goes.
  await press(button(page, "Cast"));
  await press(spell(page, LR));
  await expect(choice(page)).toHaveValue("");
  await press(card(page, "Sarah"));
  await press(button(page, `Cast ${LR}`));
  await expect(lines(page).filter({ hasText: LR }).last()).toContainText("Sarah: no longer Poisoned.", { timeout: 15_000 });
  const cured = await stateOf(request, at);
  const both = castsOf(cured, at.sam, LR);
  expect(both).toHaveLength(2);
  expect(both[1]!.cast).toMatchObject({ results: [{ targetId: at.sarah, ended: { what: "poisoned" } }], own: ["The Poisoned card is taken off Sarah."] });
  expect(slotsOf(cured, at.sam)).toEqual([4, 1, 2]);
  expect(await cardsOf(request, at, at.sarah)).toEqual([]);
}

test("Lesser Restoration from the screen: it asks which of two conditions it ends, takes the hold off Sarah, and a round later the card", async ({ page, request }) => {
  const at = await begin(page, request);
  await restore(page, request, at, (x) => x.click());
});

test("outside a fight the form on the story's page says what the app ends, waits until somebody is ticked, and the card goes", async ({ page, request }) => {
  const at = await home(page, request);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  await choose(form, "Which spell", LR);
  await expect(form.locator("[data-cast-plan]")).toContainText("The app casts it and rolls nothing.");
  await expect(form.locator("[data-cast-ends]")).toHaveText(ENDS);
  await expect(form.locator("[data-cast-most]")).toHaveText("One creature.");
  await expect(form.locator("[data-cast-choice] option")).toHaveText(["The one they have", "Blinded", "Deafened", "Paralyzed", "Poisoned"]);
  // "You touch a creature": nobody is ticked yet, and the button waits.
  await expect(form.getByRole("button", { name: "Cast it" })).toBeDisabled();
  await form.getByRole("group", { name: "Cast at" }).getByLabel("Sarah").check();
  await form.getByRole("button", { name: "Cast it" }).click();
  await expect(page.locator("[data-cast]").last()).toContainText("Sarah: no longer Poisoned.", { timeout: 15_000 });
  const cured = await stateOf(request, at);
  const made = castsOf(cured, at.sam, LR);
  expect(made).toHaveLength(1);
  expect(made[0]!.cast).toMatchObject({ results: [{ targetId: at.sarah, ended: { what: "poisoned" } }], own: ["The Poisoned card is taken off Sarah."] });
  expect(slotsOf(cured, at.sam)).toEqual([4, 2, 2]);
  expect(await cardsOf(request, at, at.sarah)).toEqual([]);
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await restore(page, request, at, (x) => x.tap(), async () => {
    for (const box of [await ends(page).boundingBox(), await choice(page).boundingBox(), await button(page, `Cast ${LR}`).boundingBox(), await page.getByRole("alert").filter({ hasText: WHICH }).boundingBox()]) {
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

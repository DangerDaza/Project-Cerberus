import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { choose, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Aid (docs/rulebook.md R201). In a fight Sam casts it at Sarah, Callum Reyes and himself from the fight's screen: the
// screen says what the app keeps, and each of the three cards counts 5 more Hit Points and a maximum 5 higher. At a
// desk and on a phone. And outside a fight, from the form on the story's page with a level 3 slot: 10 for Sarah, the
// same spell again adds nothing, and after a Long Rest she is back at her own maximum.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const keeps = (page: Page) => screen(page).locator("[data-cast-keeps]");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const KEEPS =
  "Each target's Hit Point maximum and Hit Points are 5 higher for 8 hours, and 5 more for each spell slot level above 2: the app adds them by itself, and when the spell ends nobody keeps more Hit Points than their maximum. Cast again on somebody who has it, only what the new casting gives beyond the first is added.";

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
const castsOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice?.cast?.spell === "Aid" ? [m.dice] : []));
const slotsOf = (state: PlayState, who: number): number[] => state.rulebook!.casting!.find((c) => c.personId === who)!.slots.map((s) => s.left);
/** Somebody's Hit Points and their maximum, as the page is given them. */
const stands = (state: PlayState, who: number): [number, number] => {
  const s = state.rulebook!.standing!.find((x) => x.personId === who)!;
  return [s.standing.hp, s.max];
};

/** A story with Sarah, Walter Brask and Callum Reyes in its scene, and its page open. Everyone has 20 Hit Points. */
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
  const sheet = (initiative: number) => ({ scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 20, ac: 12, initiative }, attacks: [dagger] });
  const casting = { ability: "wis", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: [{ name: "Aid", per: 0, asLevel: 0 }] };
  const all = { sam: { ...sheet(9), casting }, sarah: sheet(5), walter: sheet(2), callum: sheet(0) };
  for (const who of ["sam", "sarah", "walter", "callum"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  return at;
}

/** A fight begun in it, with Walter Brask alone against the others, on Sam's turn. Sarah is hurt: 8 of her 20. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const at = await home(page, request);
  await json(await request.post(`${storyOf(at)}/book/hp`, { data: { personId: at.sarah, action: "damage", amount: 12 } }));
  const side = (who: number, s: string) => ({ personId: who, side: s, surprised: false });
  const fighters = [side(at.sam, "with"), side(at.sarah, "with"), side(at.callum, "with"), side(at.walter, "against")];
  const begun = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "start", fighters } }));
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while its parts stand on the screen. */
async function aid(page: Page, request: APIRequestContext, at: At, press: (at: Locator) => Promise<void>, looked: (parts: Locator[]) => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sarah")).toContainText("8 of 20");

  await press(button(page, "Cast"));
  await press(spell(page, "Aid"));
  await expect(keeps(page)).toContainText(KEEPS);
  await expect(screen(page)).toContainText("Press whom it is for, 3 at most");
  await looked([keeps(page), button(page, "Cast Aid")]);
  for (const name of ["Sarah", "Callum Reyes", "Sam Calloway"]) await press(card(page, name));
  await press(button(page, "Cast Aid"));

  // Nothing is rolled. The one who was hurt has 5 more than she had, the others are whole with 25.
  await expect(card(page, "Sarah")).toContainText("13 of 25", { timeout: 15_000 });
  await expect(card(page, "Callum Reyes")).toContainText("25 of 25");
  await expect(card(page, "Sam Calloway")).toContainText("25 of 25");
  const line = screen(page).locator("[data-cast]").last();
  await expect(line).toContainText("Sarah: Hit Points and their maximum 5 higher");
  await expect(line).not.toContainText("healed");
  await looked([line, card(page, "Sarah")]);
  const after = await stateOf(request, at);
  expect(castsOf(after)[0]!.gives).toMatchObject([at.sarah, at.callum, at.sam].map((personId) => ({ what: "hp-max", personId, amount: 5, minutes: 480 })));
  expect(stands(after, at.walter)).toEqual([20, 20]);
  expect(slotsOf(after, at.sam)).toEqual([4, 2, 2]);
  expect(after.rulebook!.casting!.find((c) => c.personId === at.sam)!.holding).toBe("");
}

test("Aid from the fight's screen: three of them have 5 more Hit Points and a maximum 5 higher", async ({ page, request }) => {
  const at = await begin(page, request);
  await aid(page, request, at, (x) => x.click());
});

test("outside a fight a higher slot gives more, the same again gives nothing, and a Long Rest ends it", async ({ page, request }) => {
  const at = await home(page, request);
  const castIt = async (): Promise<void> => {
    await page.getByRole("button", { name: "Cast", exact: true }).click();
    const form = page.getByRole("form", { name: "Cast" });
    await choose(form, "Which spell", "Aid");
    await expect(form.locator("[data-cast-keeps]")).toContainText(KEEPS);
    await expect(form.locator("[data-cast-most]")).toHaveText("At most 3 creatures.");
    await form.locator(".field").filter({ has: page.locator(".field-label").getByText("Spell slot", { exact: true }) }).locator("select").selectOption("3");
    await form.getByRole("group", { name: "Cast at" }).getByLabel("Sarah").check();
    await form.getByRole("button", { name: "Cast it" }).click();
    await expect(form).toBeHidden();
  };
  await castIt();
  const line = page.locator("[data-cast]").last();
  await expect(line).toContainText("Sarah: Hit Points and their maximum 10 higher, is unhurt.", { timeout: 15_000 });
  expect(stands(await stateOf(request, at), at.sarah)).toEqual([30, 30]);
  await finished(page);

  await castIt();
  await expect.poll(async () => castsOf(await stateOf(request, at)).length).toBe(2);
  const again = await stateOf(request, at);
  expect(stands(again, at.sarah)).toEqual([30, 30]);
  expect(castsOf(again)[1]!.cast!.results[0]!.more).toContain("this casting gives them nothing more");
  await expect(line).toContainText("Sarah: no more than they have from Aid already.");

  const rested = await json<PlayState>(await request.post(`${storyOf(at)}/book/rest`, { data: { kind: "long", people: [{ personId: at.sarah }, { personId: at.sam }] } }));
  expect(stands(rested, at.sarah)).toEqual([20, 20]);
  expect((rested.rulebook!.lasting ?? []).filter((g) => g.what === "hp-max")).toEqual([]);
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await aid(page, request, at, (x) => x.tap(), async (parts) => {
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

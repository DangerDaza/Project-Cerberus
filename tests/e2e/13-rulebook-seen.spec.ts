import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// A spell for "a creature you can see" (docs/rulebook.md R117). Sam's Fog Cloud goes up around Walter Brask. On her
// turn Sarah chooses Hold Person: the screen says beforehand that it is for somebody its caster can see, the casting
// at Walter Brask in the fog is refused with the reason and spends nothing, and the same spell at Callum Reyes, who
// stands in the open, is cast. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const sees = (page: Page) => screen(page).locator("[data-cast-sees]");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const FC = "Fog Cloud";
const HP = "Hold Person";
const SEEN = "It is for somebody its caster can see: not cast at whoever is Invisible, hidden or in fog to them, nor by a caster who is Blinded.";
const REFUSED = "Hold Person is for somebody its caster can see, and Sarah cannot see Walter Brask in the fog.";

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
const castsOf = (state: PlayState, who: number): DiceRoll[] => state.messages.flatMap((m) => (m.dice?.cast?.personId === who ? [m.dice] : []));
const slotsOf = (state: PlayState, who: number): number[] => state.rulebook!.casting!.find((c) => c.personId === who)!.slots.map((s) => s.left);

/** A story with Sarah, Walter Brask and Callum Reyes in its scene and a fight begun: Sam, then Sarah, against the other two. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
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
  const sheets = {
    sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [FC, HP]) },
    sarah: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger], casting: casting("wis", [HP, "Cure Wounds"]) },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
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
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the refusal stands on the screen. */
async function unseen(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says it of Hold Person before it is chosen for good, and not of Fog Cloud, which is cast on a point.
  await press(button(page, "Cast"));
  await press(spell(page, HP));
  await expect(sees(page)).toHaveText(SEEN);
  await press(spell(page, FC));
  await expect(sees(page)).toHaveCount(0);
  await press(card(page, "Walter Brask"));
  await press(button(page, "Cast Fog Cloud"));
  await expect(card(page, "Walter Brask")).toContainText("in the fog", { timeout: 15_000 });

  // Sarah's turn. Hold Person at Walter Brask, whom she cannot see in the fog: refused, with the reason.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  const before = await stateOf(request, at);
  expect(slotsOf(before, at.sarah)).toEqual([4, 3]);
  await press(button(page, "Cast"));
  await press(spell(page, HP));
  await expect(sees(page)).toHaveText(SEEN);
  await press(card(page, "Walter Brask"));
  await press(button(page, "Cast Hold Person"));
  await expect(page.getByRole("alert").filter({ hasText: REFUSED })).toBeVisible({ timeout: 15_000 });
  await looked();
  // Nothing was cast and nothing was spent: her spell slots and her action are as they were.
  const refused = await stateOf(request, at);
  expect(castsOf(refused, at.sarah)).toEqual([]);
  expect(slotsOf(refused, at.sarah)).toEqual([4, 3]);
  expect(refused.messages).toHaveLength(before.messages.length);
  await expect(card(page, "Walter Brask")).not.toContainText("paralyzed");

  // The same spell at Callum Reyes, who stands in the open, is cast: his saving throw is a 12 against her 14.
  await press(card(page, "Callum Reyes"));
  await press(button(page, "Cast Hold Person"));
  await expect.poll(async () => castsOf(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(1);
  const cast = await stateOf(request, at);
  const made = castsOf(cast, at.sarah)[0]!;
  expect(made.cast).toMatchObject({ spell: HP, slot: 2 });
  expect(made.cast!.results).toMatchObject([{ targetId: at.callum, save: { dc: 14, success: false } }]);
  expect(slotsOf(cast, at.sarah)).toEqual([4, 2]);
  await expect(card(page, "Callum Reyes")).toContainText("paralyzed", { timeout: 15_000 });
}

test("a spell for a creature its caster can see is refused at somebody in the fog, with the reason, and cast at somebody in the open", async ({ page, request }) => {
  const at = await begin(page, request);
  await unseen(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await unseen(page, request, at, (x) => x.tap(), async () => {
    for (const box of [await sees(page).boundingBox(), await page.getByRole("alert").filter({ hasText: REFUSED }).boundingBox()]) {
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// A condition card on a fighter is named on their card on the fight's screen (docs/rulebook.md R127). Sarah has a
// Poisoned card and Sam an Exhaustion 2 card, both given by hand before the fight: each is named on its fighter, and
// goes when the card is ended. What a line of the fight left is said once, also with a card of the same name beside
// it. At a desk and on a phone.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const has = (page: Page, name: string) => card(page, name).locator("[data-fighter-has]");
const given = (page: Page, name: string) => card(page, name).locator(".fighter-given");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: [{ name: "Hold Person", per: 0, asLevel: 0 }] };
const blank = { rank: "body", must: "", changes: "", cause: "", target: "", how: "", strength: 2, seen: "open" };
const POISONED = { ...blank, name: "Poisoned", cant: "Do anything that takes effort as well as they usually would", endsWhen: "The poison runs its course or is cured" };
const PARALYZED = { ...blank, name: "Paralyzed", cant: "Move or speak", endsWhen: "Whatever holds them lets go" };
const TIRED = { ...blank, name: "Exhaustion 2", cant: "Keep up their usual pace or effort", endsWhen: "They have rested a full night for each level of it" };

const SAYS = (who: string, name: string): string => `${who} has the ${name} card: it lasts until it is ended, and no turn of the fight ends it.`;

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}
interface Card {
  id: number;
  personId: number;
  name: string;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const give = async (request: APIRequestContext, at: At, who: number, what: object): Promise<Card[]> =>
  (await json<{ conditions: Card[] }>(await request.post(`/api/worlds/${at.worldId}/people/${who}/conditions`, { data: { ...what, storyId: at.storyId } }))).conditions;

/** The fight's screen, opened afresh. */
async function open(page: Page, at: At): Promise<void> {
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

/** A story played the Full way with a Poisoned card on Sarah and an Exhaustion 2 card on Sam, and a fight begun in it on Sam's turn. */
async function begin(page: Page, request: APIRequestContext): Promise<At & { poisoned: number }> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "Something in the stew",
        playerId: id("Sam Calloway"),
        scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Sarah"), id("Walter Brask")],
        opening: "Sam gets home after two nights on the road, and Sarah has not been well since supper.",
      },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: { scores: { ...SCORES, int: 20 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger], casting },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await give(request, at, at.sam, TIRED);
  const cards = await give(request, at, at.sarah, POISONED);
  const poisoned = cards.find((c) => c.personId === at.sarah && c.name === "Poisoned")!.id;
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
        ],
      },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await open(page, at);
  return { ...at, poisoned };
}

test("a card given by hand is named on its fighter, and goes when it is ended", async ({ page, request }) => {
  const at = await begin(page, request);
  await expect(has(page, "Sarah")).toHaveText([", poisoned"]);
  await expect(has(page, "Sarah")).toHaveAttribute("title", SAYS("Sarah", "Poisoned"));
  await expect(has(page, "Sam Calloway")).toHaveText([", exhaustion 2"]);
  await expect(has(page, "Sam Calloway")).toHaveAttribute("title", SAYS("Sam Calloway", "Exhaustion 2"));
  // Walter has no card, and his fighter's card names none.
  await expect(has(page, "Walter Brask")).toHaveCount(0);

  // Sarah's card is ended by hand: the fight's screen names it no longer, and Sam's is as it was.
  await json(await request.post(`/api/worlds/${at.worldId}/conditions/${at.poisoned}/end`, { data: { reason: "The stew has run its course.", storyId: at.storyId } }));
  await open(page, at);
  await expect(has(page, "Sam Calloway")).toHaveText([", exhaustion 2"]);
  await expect(has(page, "Sarah")).toHaveCount(0);
});

test("what a line of the fight left is said once, also with a card of the same name", async ({ page, request }) => {
  const at = await begin(page, request);
  // Sam holds Walter with a spell: the line leaves Paralyzed on him, and his fighter's card says so from the line.
  const held = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sam, spell: "Hold Person", targets: [at.walter] } }));
  expect(held.rulebook!.counted[at.walter]).toEqual(["Paralyzed"]);
  expect(held.rulebook!.carded?.[at.walter]).toBeUndefined();
  await open(page, at);
  await expect(given(page, "Walter Brask").filter({ hasText: "paralyzed" })).toHaveCount(1);
  await expect(has(page, "Walter Brask")).toHaveCount(0);

  // A Paralyzed card beside it is not said a second time, and a Poisoned card is.
  await give(request, at, at.walter, PARALYZED);
  await give(request, at, at.walter, POISONED);
  await open(page, at);
  await expect(given(page, "Walter Brask").filter({ hasText: "paralyzed" })).toHaveCount(1);
  await expect(has(page, "Walter Brask")).toHaveText([", poisoned"]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the cards fit on their fighters", async ({ page, request }) => {
    await begin(page, request);
    await expect(has(page, "Sarah")).toHaveText([", poisoned"]);
    await expect(has(page, "Sam Calloway")).toHaveText([", exhaustion 2"]);
    for (const name of ["Sarah", "Sam Calloway"]) {
      const box = (await has(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

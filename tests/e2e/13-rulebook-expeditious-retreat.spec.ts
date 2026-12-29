import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Expeditious Retreat (docs/rulebook.md R144). Sam casts it from the fight's screen: it takes his Bonus Action and
// is the Dash action as well, so his turn has 60 feet, and his card says he runs for a Bonus Action. On his next
// turn a walk on the map past his Speed takes his Bonus Action and not his action, and the words under the map say
// so before it is walked. At a desk and on a phone.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const map = (page: Page) => page.locator("[data-fight-map]");
const piece = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const go = (page: Page) => page.locator("[data-map-go]");
const turn = (page: Page) => page.locator("[data-fight-turn]");
const leftOf = (page: Page, what: string) => page.locator(`[data-left="${what}"]`);

const ER = "Expeditious Retreat";
const SCORES = { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const fightPage = (at: At): string => `/#/world/${at.worldId}/story/${at.storyId}/fight`;
const next = async (request: APIRequestContext, at: At): Promise<number> => (await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }))).rulebook!.fight!.turn;

/** A fight on the open ground: Sam acts first and has the spell, then Sarah, then Walter Brask. It is Sam's turn. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The yard behind the house", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: { ability: "int", level: 1, slots: [2], pact: null, dc: null, attack: null, spells: [{ name: ER, per: null }] } },
    sarah: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 5 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: -5 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  // The opening is written first.
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, {
      data: { do: "start", ground: "open", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
  await expect(page.locator(".wipe")).toHaveCount(0);
  return at;
}

/**
 * Where a square is on the screen. A square far off may be outside the map's window, on a phone above all: "Farther"
 * shows more of the ground, as a pinch would, until the square is in it.
 */
async function spotOf(page: Page, x: number, y: number, press: (at: Locator) => Promise<void>): Promise<{ x: number; y: number }> {
  for (let n = 0; n < 5; n++) {
    const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
    const box = (await map(page).locator("> svg").boundingBox())!;
    const spot = { x: box.x + (x + 0.5 - left!) * cell!, y: box.y + (y + 0.5 - top!) * cell! };
    if (spot.x > box.x + 10 && spot.x < box.x + box.width - 10 && spot.y > box.y + 10 && spot.y < box.y + box.height - 10) return spot;
    await press(page.getByRole("button", { name: "Farther", exact: true }));
  }
  throw new Error(`square ${x},${y} is not in the map's window`);
}
const placeOf = async (p: Locator): Promise<[number, number]> => (await p.getAttribute("data-at"))!.split(",").map(Number) as [number, number];

interface Hands {
  press: (at: Locator) => Promise<void>;
  square: (page: Page, x: number, y: number) => Promise<void>;
  /** Asked with what should be inside the screen's width. */
  looked: (parts: Locator[]) => Promise<void>;
}

/** The whole of it, with a mouse or a thumb. */
async function retreat(page: Page, request: APIRequestContext, at: At, hands: Hands): Promise<void> {
  await expect(map(page)).toBeVisible();
  await expect(leftOf(page, "Move")).toContainText("30 feet");
  await expect(card(page, "Sam Calloway")).not.toContainText("runs for a Bonus Action");

  // Cast: his Bonus Action, and the Dash action with it.
  await hands.press(button(page, "Cast"));
  await hands.press(screen(page).getByRole("button", { name: /^Expeditious Retreat/ }));
  await hands.press(button(page, `Cast ${ER}`));
  await expect(screen(page).locator(".fight-log")).toContainText("Sam Calloway casts Expeditious Retreat", { timeout: 15_000 });
  await expect(leftOf(page, "Bonus Action")).toContainText("used");
  await expect(leftOf(page, "Action")).not.toContainText("used");
  await expect(leftOf(page, "Move")).toContainText("60 feet");
  await expect(card(page, "Sam Calloway")).toContainText("runs for a Bonus Action");
  await expect(card(page, "Sarah")).not.toContainText("runs for a Bonus Action");
  await hands.looked([card(page, "Sam Calloway"), leftOf(page, "Move")]);

  // Sarah's turn and Walter's, passed from here so that the screen makes no move of its own.
  await page.goto("about:blank");
  expect(await next(request, at)).toBe(at.sarah);
  expect(await next(request, at)).toBe(at.walter);
  expect(await next(request, at)).toBe(at.sam);
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
  await expect(leftOf(page, "Move")).toContainText("30 feet");
  await expect(leftOf(page, "Bonus Action")).not.toContainText("used");
  await expect(card(page, "Sam Calloway")).toContainText("runs for a Bonus Action");

  // Seven squares along the row are 35 feet: five past his Speed. The words say what that takes before it is walked.
  const [x, y] = await placeOf(piece(page, "Sam Calloway"));
  await hands.square(page, x - 7, y);
  const offer = page.locator("[data-map-walk]");
  await expect(offer).toContainText("Sam Calloway walks 35 feet with the Dash action, for their Bonus Action, and has 25 left.");
  await expect(go(page)).toHaveText("Dash there");
  await hands.looked([offer, go(page)]);
  await hands.press(go(page));
  await expect(piece(page, "Sam Calloway")).toHaveAttribute("data-at", `${x - 7},${y}`);
  await expect(leftOf(page, "Bonus Action")).toContainText("used");
  await expect(leftOf(page, "Action")).not.toContainText("used");
  await expect(leftOf(page, "Move")).toContainText("25 feet");

  // His action can still take the Dash action once more, and now the words name no Bonus Action. Six squares on,
  // clear of the boulder, are 30 feet, and 25 are left of the 60.
  await hands.square(page, x - 6, y - 6);
  await expect(offer).toContainText("Sam Calloway walks 30 feet with the Dash action, and has 25 left.");
  await expect(offer).not.toContainText("Bonus Action");
}

test("Expeditious Retreat from the screen: the casting is the Dash action, and from the next turn a walk past their Speed takes the Bonus Action", async ({ page, request }) => {
  const at = await begin(page, request);
  await retreat(page, request, at, {
    press: (x) => x.click(),
    square: async (p, x, y) => {
      const s = await spotOf(p, x, y, (b) => b.click());
      await p.mouse.click(s.x, s.y);
    },
    looked: async () => {},
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("the same is done with a thumb, and nothing runs over the side", async ({ page, request }) => {
    const at = await begin(page, request);
    await retreat(page, request, at, {
      press: (x) => x.tap(),
      square: async (p, x, y) => {
        const s = await spotOf(p, x, y, (b) => b.tap());
        await p.touchscreen.tap(s.x, s.y);
      },
      looked: async (parts) => {
        for (const part of parts) {
          const box = await part.boundingBox();
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(390);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      },
    });
  });
});

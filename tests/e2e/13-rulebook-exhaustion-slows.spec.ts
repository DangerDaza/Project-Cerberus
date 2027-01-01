import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet, openElse } from "./helpers.ts";

// Exhaustion slows (docs/rulebook.md R126). Sam has an Exhaustion 2 card: in a fight his turn has 20 feet of
// movement and not 30, the screen says why, and Sarah's turn beside him is as long as ever. The card's own page says
// what it does to Speed, in a world played the Full way only. At a desk and on a phone.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const turn = (page: Page) => page.locator("[data-fight-turn]");
const leftOf = (page: Page, what: string) => page.locator(`[data-left="${what}"]`);
const castRow = (page: Page, name: string) => page.locator(".cast-item", { hasText: name });
const chips = (page: Page, name: string) => castRow(page, name).locator(".condition:not(.condition-add)");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const TIRED = { name: "Exhaustion 2", rank: "body", must: "", cant: "Keep up their usual pace or effort", endsWhen: "They have rested a full night for each level of it", changes: "", cause: "", target: "", how: "", strength: 2, seen: "open" };

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;

/** A story with Sarah and Walter Brask in its scene, played the Full way, an Exhaustion 2 card on Sam, and its page open. */
async function home(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "Two nights on the road",
        playerId: id("Sam Calloway"),
        scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Sarah"), id("Walter Brask")],
        opening: "Sam gets home after two nights on the road.",
      },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger] },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await json(await request.post(`/api/worlds/${at.worldId}/people/${at.sam}/conditions`, { data: { ...TIRED, storyId: at.storyId } }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  return at;
}

/** A fight begun in it, on Sam's turn, with the fight's screen open. */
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

test("in a fight his turn has 20 feet, the screen says why, and Sarah's turn has its 30", async ({ page, request }) => {
  const at = await begin(page, request);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(leftOf(page, "Move")).toHaveText("Move 20 feet");
  await expect(leftOf(page, "tired")).toHaveText("Exhaustion: 10 feet off their Speed");

  // Sarah fights beside him and has no such card: her turn is as long as ever, and says nothing of it.
  await button(page, "End turn").click();
  await expect(turn(page)).not.toHaveText("Your turn", { timeout: 15_000 });
  expect((await json<PlayState>(await request.get(storyOf(at)))).rulebook!.fight!.turn).toBe(at.sarah);
  await expect(leftOf(page, "Move")).toHaveText("Move 30 feet");
  await expect(leftOf(page, "tired")).toHaveCount(0);
});

test("the card's own page says what it does to Speed, played the Full way only", async ({ page, request }) => {
  const at = await home(page, request);
  await openElse(page, "Who is here");
  await expect(chips(page, "Sam Calloway")).toHaveText(["Exhaustion 2"]);
  await chips(page, "Sam Calloway").first().click();
  const details = page.getByRole("dialog", { name: "Sam Calloway is Exhaustion 2" });
  await expect(details).toContainText("Every d20 roll is 2 lower for each level.");
  await expect(details.locator("[data-condition-speed]")).toHaveText("Their Speed is 10 feet less: 5 for each level.");
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();

  // The form that gives the card says it before a level is chosen.
  await castRow(page, "Sarah").hover();
  await castRow(page, "Sarah").getByRole("button", { name: "Give Sarah a tag or condition" }).click();
  const giving = page.getByRole("dialog", { name: "Give Sarah a tag or condition" });
  await expect(giving.locator('[data-told="book:Exhaustion"]')).toContainText("Every d20 roll is 2 lower for each level. Their Speed is 5 feet less for each level.");
  await page.keyboard.press("Escape");
  await expect(giving).toBeHidden();

  // Played the Light way the app counts no Speed, and says nothing of it.
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "light" } }));
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  await openElse(page, "Who is here");
  await chips(page, "Sam Calloway").first().click();
  const light = page.getByRole("dialog", { name: "Sam Calloway is Exhaustion 2" });
  await expect(light).toContainText("Every d20 roll is 2 lower for each level.");
  await expect(light.locator("[data-condition-speed]")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the line that says why fits the screen beside what is left of the turn", async ({ page, request }) => {
    await begin(page, request);
    await expect(turn(page)).toHaveText("Your turn");
    await expect(leftOf(page, "Move")).toHaveText("Move 20 feet");
    await expect(leftOf(page, "tired")).toHaveText("Exhaustion: 10 feet off their Speed");
    for (const what of ["Move", "tired"]) {
      const box = (await leftOf(page, what).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

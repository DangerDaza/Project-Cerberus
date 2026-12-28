import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Mirror Image played by the app (docs/rulebook.md R103). Sam casts it on the fight's screen, which says what the app
// keeps of it, and his card shows three duplicates. Walter Brask's attack roll hits: a d6 is thrown for each duplicate,
// one is hit instead of Sam and is destroyed, and nothing is done to Sam. A round later there is one, then none, and
// then a hit is Sam's own. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3: every d6 is "a 3 or higher".

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = (bonus: number) => ({ name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" });

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const lastLine = (state: PlayState): DiceRoll => state.messages.flatMap((m) => (m.dice ? [m.dice] : [])).at(-1)!;
const hpOf = (state: PlayState, who: number): number => state.rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;

/**
 * A story with Sarah and Walter Brask in its scene. Sam casts, has an Armor Class of 11 and acts first. Walter Brask
 * has a Dagger at +4 and acts second: 12 and 4 hit Sam's 11 every time. Sarah is on Sam's side and acts last.
 */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "int", level: 3, slots: [4, 2], pact: null, dc: null, attack: null, spells: [{ name: "Mirror Image", per: 0, asLevel: 0 }] };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 9 }, attacks: [dagger(4)], casting } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.walter}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger(4)] } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger(1)] } }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked once the duplicates are on Sam's card. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  const story = storyOf(at);
  const next = async (): Promise<PlayState> => json<PlayState>(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  /** Walter Brask's attack at Sam, on Walter's turn. */
  const strike = async (): Promise<PlayState> => json<PlayState>(await request.post(`${story}/book/attack`, { data: { personId: at.walter, targetId: at.sam, attack: "Dagger" } }));
  /** Round the table from Walter's turn to Walter's next one. */
  const round = async (): Promise<void> => {
    await next();
    await next();
    expect((await next()).rulebook!.fight!.turn).toBe(at.walter);
  };

  const begun = await json<PlayState>(
    await request.post(`${story}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] } }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of it before it is cast. It is for its caster alone: nobody is pressed.
  await press(button(page, "Cast"));
  await press(spell(page, "Mirror Image"));
  const keeps = screen(page).locator("[data-cast-keeps]");
  await expect(keeps).toContainText("Sam Calloway has 3 illusory duplicates");
  await expect(keeps).toContainText("an attack roll that hits them throws a d6 for each, and on a 3 or higher a duplicate is hit instead and is destroyed");
  await press(button(page, "Cast Mirror Image"));
  await expect(card(page, "Sam Calloway")).toContainText("3 duplicates", { timeout: 15_000 });
  const cast = await stateOf(request, at);
  expect(lastLine(cast).gives).toEqual([{ what: "duplicates", personId: at.sam, who: "Sam Calloway", by: at.sam, source: "Mirror Image", until: "minute", cast: true, amount: 3 }]);
  expect(lastLine(cast).spends).toMatchObject({ personId: at.sam, costs: ["magic", "slot"] });
  expect(lastLine(cast).cast).toMatchObject({ how: "slot", slot: 2, concentration: false });
  await expect(card(page, "Walter Brask")).not.toContainText("duplicate");
  await looked();

  // Walter Brask's attack roll hits: 16 against 11. A d6 for each of the three, all 3s: a duplicate is hit instead,
  // and nothing is done to Sam.
  expect((await next()).rulebook!.fight!.turn).toBe(at.walter);
  const first = await strike();
  expect(lastLine(first).attack).toMatchObject({ personId: at.walter, targetId: at.sam, hit: false, crit: false, damage: [], image: { dice: [3, 3, 3], left: 2, source: "Mirror Image" } });
  expect(lastLine(first).attack!.because).toContain("Mirror Image: a d6 for each of the 3 duplicates of Sam Calloway came up 3, 3 and 3. A duplicate is hit instead of Sam Calloway and is destroyed. 2 are left.");
  expect(lastLine(first)).not.toHaveProperty("book");
  expect(first.messages.at(-1)!.text).toBe("Attack roll for Walter Brask against Sam Calloway, with Dagger: d20 rolled 12, plus 4, total 16 against Armor Class 11. It strikes a duplicate of Sam Calloway, which is destroyed: nothing is done to Sam Calloway.");
  expect(hpOf(first, at.sam)).toBe(40);
  // The screen says it in short, and the card counts one fewer.
  await expect(card(page, "Sam Calloway")).toContainText("2 duplicates", { timeout: 15_000 });
  await expect(screen(page).locator(".book-line").last()).toContainText("Walter Brask hits a duplicate of Sam Calloway with Dagger.");
  // There was no hit to answer: nothing is offered.
  expect(first.rulebook!.answer ?? null).toBeNull();

  // A round later the second is destroyed, and a round after that the last: the spell ends, and the line says so.
  await round();
  const second = await strike();
  expect(lastLine(second).attack!.image).toEqual({ dice: [3, 3], left: 1, source: "Mirror Image" });
  await expect(card(page, "Sam Calloway")).toContainText("1 duplicate", { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("1 duplicates");
  await round();
  const third = await strike();
  expect(lastLine(third).attack!.image).toEqual({ dice: [3], left: 0, source: "Mirror Image" });
  expect(lastLine(third).lifts).toEqual([{ personId: at.sam, what: "duplicates", by: at.sam, source: "Mirror Image" }]);
  expect(third.messages.at(-1)!.text).toContain("That was the last of the duplicates.");
  expect(hpOf(third, at.sam)).toBe(40);
  await expect(card(page, "Sam Calloway")).not.toContainText("duplicate", { timeout: 15_000 });

  // With none left the next hit is his own: 1d4 + 2, every die a 3.
  await round();
  const fourth = await strike();
  expect(lastLine(fourth).attack).toMatchObject({ personId: at.walter, targetId: at.sam, hit: true });
  expect(lastLine(fourth).attack).not.toHaveProperty("image");
  expect(hpOf(fourth, at.sam)).toBe(35);
  await expect(screen(page).locator(".book-line").last()).toContainText("Walter Brask hits Sam Calloway with Dagger.", { timeout: 15_000 });
}

test("Mirror Image leaves three duplicates, an attack roll that hits destroys one and does nothing else, and with none left a hit is their own", async ({ page, request }) => {
  const at = await begin(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

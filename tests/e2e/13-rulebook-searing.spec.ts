import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Searing Smite keeps burning (docs/rulebook.md R135). Sam's Longsword hits Walter Brask and Searing Smite goes with
// the hit. The screen says beforehand what the app keeps of it, and Walter Brask's card says he is seared. As his
// turn begins the app deals the fire and then rolls his Constitution saving throw, each in a line of its own. One
// that fails leaves the spell on him; one that succeeds ends it and takes it off his card. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3. Sam's spell save DC is 14 (8 + 3 + 3).

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const lines = (page: Page) => screen(page).locator(".book-line, .check-line, [data-fight-told]");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const sword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Slashing" }], rider: "" };
const plain = (initiative: number, more: Record<string, unknown> = {}) => ({ scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative }, attacks: [sword], ...more });

const KEEPS = "Searing Smite's fire is on the target for a minute, taking 1d6 Fire damage as each of their turns begins, and then making a Constitution saving throw against the caster's spell save DC that ends it on a success.";
const ON_HIM = "Searing Smite's fire is on Walter Brask for a minute, taking 1d6 Fire damage as each of their turns begins, and then making a Constitution saving throw against 14 that ends it on a success.";

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const rollsOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
const hpOf = (state: PlayState, who: number): number => state.rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;

/**
 * A fight of a story played the Full way: Sam first, then Walter Brask, then Sarah. Sam has a Longsword, Searing
 * Smite and a Charisma of 16; `con` is Walter Brask's Constitution. The fight's screen is open.
 */
async function begun(page: Page, request: APIRequestContext, con: number): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "The lamp room of the old light",
        playerId: id("Sam Calloway"),
        scene: { place: "The lamp room at the top of the old light", storyTime: "2026-03-05T21:10", weather: "Wind" },
        castIds: [id("Sarah"), id("Walter Brask")],
        opening: "Sam comes up the last turn of the stair with a sword drawn, and the man by the lamp turns round.",
      },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const sheets = {
    sam: plain(9, { scores: { ...SCORES, cha: 16 }, casting: { ability: "cha", level: 5, slots: [4, 2], pact: null, dc: null, attack: null, spells: ["Searing Smite"].map((name) => ({ name, per: 0, asLevel: 0 })) } }),
    sarah: plain(0),
    walter: plain(4, { scores: { ...SCORES, con } }),
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: sheets[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const started = await json<PlayState>(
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
  expect(started.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** Sam hits, casts Searing Smite on the hit, and ends the turn: Walter Brask's begins with the fire and the saving throw. */
async function burnt(page: Page, request: APIRequestContext, at: At, press: (x: Locator) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<PlayState> {
  await expect(turn(page)).toHaveText("Your turn");
  // The Longsword hits for 5: a 12 and 5 against an Armor Class of 12.
  await press(button(page, "Attack"));
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => rollsOf(await stateOf(request, at)).filter((r) => r.attack?.personId === at.sam && r.attack.hit).length, { timeout: 15_000 }).toBe(1);

  // The screen says what the app keeps of the spell before it is cast.
  await press(button(page, "Cast"));
  await press(spell(page, "Searing Smite"));
  await expect(screen(page).locator("[data-cast-keeps]")).toHaveText(KEEPS);
  await looked();
  await press(button(page, "Cast Searing Smite"));
  await expect(card(page, "Walter Brask")).toContainText("seared, burns each turn", { timeout: 15_000 });
  await expect(card(page, "Walter Brask").locator(".fighter-given").filter({ hasText: "seared" })).toHaveAttribute("title", ON_HIM);
  const cast = await stateOf(request, at);
  const made = rollsOf(cast).findLast((r) => r.cast?.personId === at.sam)!;
  // 1d6 Fire with the hit, a 3.
  expect(made.cast!.results[0]).toMatchObject({ targetId: at.walter, strike: { with: "Longsword" }, book: { type: "damage", kind: "Fire", amount: 3 } });
  expect(made.gives).toMatchObject([{ what: "seared", personId: at.walter, by: at.sam, source: "Searing Smite", until: "minute", starts: { count: 1, sides: 6, kind: "Fire", save: { ability: "con", dc: 14 } } }]);
  expect(hpOf(cast, at.walter)).toBe(80 - 5 - 3);

  // His turn begins: the app deals the fire and then rolls the saving throw. He plays his turn, and it is Sarah's.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  return stateOf(request, at);
}

test("as their turn begins the app deals Searing Smite's fire and rolls the saving throw, and one that fails leaves it on them", async ({ page, request }) => {
  // A Constitution of 10 adds nothing: 12 against 14 fails.
  const at = await begun(page, request, 10);
  const after = await burnt(page, request, at, (x) => x.click());
  const began = rollsOf(after).filter((r) => r.began);
  expect(began).toHaveLength(2);
  expect(began[0]!.book).toMatchObject({ type: "damage", personId: at.walter, amount: 3, kind: "Fire", taken: 3, from: "Searing Smite" });
  expect(began[1]!.label).toBe("Searing Smite, as their turn begins");
  expect(began[1]!.check).toMatchObject({ personId: at.walter, kind: "save", ability: "con", dc: 14, dice: [12], success: false });
  expect(began[1]!.check!.because).toContain("Searing Smite goes on.");
  expect(began[1]!.lifts).toBeUndefined();
  expect(hpOf(after, at.walter)).toBe(80 - 5 - 3 - 3);
  // The fight's short lines say what did it, and how the saving throw came out.
  await expect(lines(page).filter({ hasText: "takes 3 Fire damage from Searing Smite." })).toHaveCount(1);
  await expect(lines(page).filter({ hasText: "Searing Smite, as their turn begins" })).toHaveCount(1);
  await expect(card(page, "Walter Brask")).toContainText("seared, burns each turn");
});

test("a saving throw that succeeds ends Searing Smite, on a phone as at a desk", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const fits = async (boxes: ({ x: number; width: number } | null)[]): Promise<void> => {
    for (const box of boxes) {
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  };
  // A Constitution of 14 adds 2: 14 against 14 succeeds.
  const at = await begun(page, request, 14);
  const after = await burnt(
    page,
    request,
    at,
    async (x) => {
      await x.scrollIntoViewIfNeeded();
      await x.tap();
    },
    async () => {
      const keeps = screen(page).locator("[data-cast-keeps]");
      await keeps.scrollIntoViewIfNeeded();
      await fits([await keeps.boundingBox(), await button(page, "Cast Searing Smite").boundingBox()]);
    },
  );
  const began = rollsOf(after).filter((r) => r.began);
  expect(began).toHaveLength(2);
  // The fire is dealt first, and then the saving throw ends the spell.
  expect(began[0]!.book).toMatchObject({ type: "damage", personId: at.walter, amount: 3, kind: "Fire", from: "Searing Smite" });
  expect(began[1]!.check).toMatchObject({ ability: "con", dc: 14, dice: [12], success: true });
  expect(began[1]!.check!.because).toContain("Searing Smite ends: nothing of it is left on Walter Brask.");
  expect(began[1]!.lifts).toEqual([{ personId: at.walter, by: at.sam, source: "Searing Smite" }]);
  expect(hpOf(after, at.walter)).toBe(80 - 5 - 3 - 3);
  // It is off his card, and his next turn begins with nothing.
  await expect(card(page, "Walter Brask")).not.toContainText("seared");
  await fits([await card(page, "Walter Brask").boundingBox()]);
  await context.close();
});

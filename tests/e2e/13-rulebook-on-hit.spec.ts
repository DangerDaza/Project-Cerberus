import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { choose, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The spells cast as a blow lands go with that blow (docs/rulebook.md R134). Sam has a Longsword, Divine Smite and
// Searing Smite, and Walter Brask's sheet says Undead. On the fight's screen Divine Smite waits "After a hit" until
// Sam's Longsword has hit; then it is cast with no one pressed, goes at Walter Brask, and the app rolls its dice:
// 2d8, one more for a level 2 spell slot and one more for an Undead. Out of a fight the Cast form has nobody to
// tick for Searing Smite, and a second spell on the same hit is refused with the reason. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const goes = (page: Page) => screen(page).locator("[data-cast-strike]");
const lines = (page: Page) => screen(page).locator(".book-line, [data-fight-told]");
const bookLines = (page: Page) => page.locator(".book-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const sword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Slashing" }], rider: "" };
const plain = (initiative: number, more: Record<string, unknown> = {}) => ({ scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative }, attacks: [sword], ...more });

const FIRST = "It goes with a hit: they attack first.";
const SINCE = "It goes straight after a hit, and they have done something else since.";
const NO_HIT = "Divine Smite is cast as a blow lands, and Sam Calloway has hit nobody just now. They attack first, and cast it straight after an attack of theirs hits.";
const DONE_SINCE = "Divine Smite is cast straight after the hit, and Sam Calloway has done something else since their last attack. It waits for the next attack of theirs that hits.";
const keeps = (dice: string): string =>
  `It goes with a hit: cast it straight after an attack with a Melee weapon or an Unarmed Strike hits, and it is for the one who was hit. The app rolls its ${dice} Radiant damage with the casting, and 1d8 more against a Fiend or an Undead by their sheet, twice the dice when the hit was a Critical Hit.`;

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
const castsOf = (state: PlayState, who: number): DiceRoll[] => rollsOf(state).filter((r) => r.cast?.personId === who);
const slotsOf = (state: PlayState, who: number): number[] => state.rulebook!.casting!.find((c) => c.personId === who)!.slots.map((s) => s.left);

/** A story played the Full way with Sarah and Walter Brask in its scene. Sam has a Longsword and two smites; Walter Brask's sheet says Undead. */
async function made(request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "The cellar under the mill",
        playerId: id("Sam Calloway"),
        scene: { place: "The cellar under the old mill", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Sarah"), id("Walter Brask")],
        opening: "Sam goes down the cellar steps with a sword drawn, and something at the bottom gets up.",
      },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const sheets = {
    sam: plain(9, { casting: { ability: "cha", level: 5, slots: [4, 2], pact: null, dc: null, attack: null, spells: ["Divine Smite", "Searing Smite"].map((name) => ({ name, per: 0, asLevel: 0 })) } }),
    sarah: plain(4),
    walter: plain(2, { kind: "Undead" }),
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: sheets[who] }));
  return at;
}

/** A fight begun in it: Sam first, with Sarah, against Walter Brask. The fight's screen is open. */
async function begin(page: Page, request: APIRequestContext, at: At): Promise<void> {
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
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

/** On the fight's screen: the smite waits, Sam hits, the smite goes with the hit. `looked` is asked while its words show. */
async function smitten(page: Page, request: APIRequestContext, at: At, press: (x: Locator) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");
  // Before any hit of this turn the spell waits for one, and the app refuses it whatever is sent.
  await press(button(page, "Cast"));
  await expect(spell(page, "Divine Smite")).toBeDisabled();
  await expect(spell(page, "Divine Smite")).toHaveAttribute("title", FIRST);
  await expect(spell(page, "Divine Smite")).toContainText("After a hit");
  const before = await stateOf(request, at);
  const no = await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sam, spell: "Divine Smite", targets: [at.walter] } });
  expect(no.status()).toBe(409);
  expect(((await no.json()) as { error: string }).error).toBe(NO_HIT);
  const refused = await stateOf(request, at);
  expect(refused.messages).toHaveLength(before.messages.length);
  expect(slotsOf(refused, at.sam)).toEqual([4, 2]);

  // The Longsword hits: a 12 and 5 against an Armor Class of 12.
  await press(button(page, "Attack"));
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => rollsOf(await stateOf(request, at)).filter((r) => r.attack?.personId === at.sam && r.attack.hit).length, { timeout: 15_000 }).toBe(1);

  // Now it can be cast, with nobody pressed: it is for the one who was hit. A level 2 spell slot is a die more.
  await press(button(page, "Cast"));
  await expect(spell(page, "Divine Smite")).toBeEnabled();
  await press(spell(page, "Divine Smite"));
  await expect(goes(page)).toHaveText(keeps("2d8"));
  await screen(page).getByLabel("Spell slot").selectOption("2");
  await expect(goes(page)).toHaveText(keeps("3d8"));
  await looked();
  await press(button(page, "Cast Divine Smite"));
  await expect.poll(async () => castsOf(await stateOf(request, at), at.sam).length, { timeout: 15_000 }).toBe(1);

  // 2d8, one more for the level 2 slot, one more for an Undead: four 3s are 12 Radiant damage, on Walter Brask.
  const after = await stateOf(request, at);
  const line = castsOf(after, at.sam)[0]!;
  expect(line.cast).toMatchObject({ spell: "Divine Smite", how: "slot", slot: 2 });
  expect(line.cast!.results).toHaveLength(1);
  expect(line.cast!.results[0]).toMatchObject({ targetId: at.walter, strike: { with: "Longsword" }, book: { type: "damage", personId: at.walter, kind: "Radiant", amount: 12, taken: 12 } });
  expect(line.cast!.results[0]!.damage).toEqual([{ kind: "Radiant", dice: [3, 3, 3, 3], sides: 8, plus: 0, total: 12 }]);
  expect(line.cast!.own).toEqual(expect.arrayContaining(["Divine Smite: 1d8 more with a level 2 spell slot.", "Divine Smite: 1d8 more, since Walter Brask is an Undead by their sheet."]));
  expect(line.spends).toMatchObject({ personId: at.sam, costs: ["bonus", "slot"] });
  expect(slotsOf(after, at.sam)).toEqual([4, 1]);
  await expect(lines(page).filter({ hasText: "Divine Smite" }).last()).toContainText("Walter Brask: with the hit, 12 Radiant damage", { timeout: 15_000 });

  // The moment is gone with it: the same hit takes no second spell, and the button to cast it is not to be pressed.
  await press(button(page, "Cast"));
  await expect(spell(page, "Searing Smite")).toBeDisabled();
  await expect(spell(page, "Searing Smite")).toHaveAttribute("title", SINCE);
  await expect(button(page, "Cast Divine Smite")).toBeDisabled();
  await expect(turn(page).locator("xpath=..")).toContainText("It waits for a hit of theirs.");
}

test("on the fight's screen Divine Smite waits for a hit, goes at the one who was hit, and the app rolls its dice", async ({ page, request }) => {
  const at = await made(request);
  await begin(page, request, at);
  await smitten(page, request, at, (x) => x.click());
  // The newest line's dice say what it went with and why it was that many.
  await screen(page).getByRole("button", { name: "Dice", exact: true }).last().click();
  await expect(screen(page).getByText("It goes with Sam Calloway's hit with their Longsword.")).toBeVisible();
  await expect(screen(page).getByText("Divine Smite: 1d8 more, since Walter Brask is an Undead by their sheet.")).toBeVisible();
});

test("out of a fight the Cast form has nobody to tick for a smite, and a second one on the same hit is refused with the reason", async ({ page, request }) => {
  const at = await made(request);
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  // The Longsword hits Walter Brask for 5.
  const hit = await json<PlayState>(await request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.sam, targetId: at.walter, attack: "Longsword" } }));
  expect(rollsOf(hit).at(-1)!.attack).toMatchObject({ hit: true, name: "Longsword" });
  await page.reload();
  await finished(page);

  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const cast = page.getByRole("form", { name: "Cast" });
  await choose(cast, "Which spell", "Searing Smite");
  await expect(cast.locator("[data-cast-strike-at]")).toHaveText(/The one who was hit: nobody is ticked for it\./);
  await expect(cast.getByRole("group", { name: "Cast at" }).locator("label.check")).toHaveCount(0);
  await expect(cast.locator("[data-cast-plan]")).toContainText("The app rolls its damage for the one who was hit.");
  await expect(cast.locator("[data-cast-strike]")).toContainText("The app rolls its 1d6 Fire damage with the casting, twice the dice when the hit was a Critical Hit.");
  await cast.getByRole("button", { name: "Cast it" }).click();
  await expect(bookLines(page).last()).toContainText("Walter Brask: with the hit, 3 Fire damage", { timeout: 15_000 });
  const seared = castsOf(await stateOf(request, at), at.sam);
  expect(seared).toHaveLength(1);
  expect(seared[0]!.cast!.results[0]).toMatchObject({ targetId: at.walter, strike: { with: "Longsword" }, book: { type: "damage", kind: "Fire", amount: 3 } });

  // Divine Smite on the same hit: the form shows why not, and nothing is cast or spent.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await choose(cast, "Which spell", "Divine Smite");
  await cast.getByRole("button", { name: "Cast it" }).click();
  await expect(page.getByRole("alert").filter({ hasText: DONE_SINCE })).toBeVisible({ timeout: 15_000 });
  const after = await stateOf(request, at);
  expect(castsOf(after, at.sam)).toHaveLength(1);
  expect(slotsOf(after, at.sam)).toEqual([3, 2]);
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await made(request);
  const fits = async (boxes: ({ x: number; width: number } | null)[]): Promise<void> => {
    for (const box of boxes) {
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  };
  await begin(page, request, at);
  await smitten(
    page,
    request,
    at,
    async (x) => {
      await x.scrollIntoViewIfNeeded();
      await x.tap();
    },
    async () => {
      await goes(page).scrollIntoViewIfNeeded();
      await fits([await goes(page).boundingBox(), await button(page, "Cast Divine Smite").boundingBox()]);
      expect((await button(page, "Cast Divine Smite").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    },
  );
  await fits([]);
  await context.close();
});

import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { atRest, ensureConnected, finished, json, newStreet, openSheet } from "./helpers.ts";

// A stat block's Immunity to conditions (docs/rulebook.md R115). The Skeleton's stat block fills Walter Brask's sheet
// with the two conditions that never take hold of it, and a third is ticked by hand. Then a fight: Sam's Ray of
// Sickness hits Walter Brask, who is not Poisoned, and Sarah's maul lands with Topple, which asks him no saving throw
// and leaves him standing; each line says why. A round on, the same ray leaves Callum Reyes Poisoned. At a desk and
// on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
/** The rule book's lines on the screen. */
const lines = (page: Page) => screen(page).locator(".book-line, [data-fight-told]");
/** What a spell would have left on somebody and did not, in its line's short words. */
const refused = (page: Page) => screen(page).locator("[data-cast-off]");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const maul = { name: "Maul", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 2, sides: 6, plus: 0, kind: "Bludgeoning" }], rider: "Mastery, Topple: as the book has it." };
const RAY = "Ray of Sickness";
const NOT_POISONED = "Walter Brask cannot be Poisoned: Immunity.";
const NOT_PRONE = "Topple: Walter Brask cannot be Prone: Immunity.";
const KEPT_OFF = "Conditions that never take hold";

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

/** A world played Full with a story: Sarah, Walter Brask and Callum Reyes in its scene. */
async function made(request: APIRequestContext): Promise<At> {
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
  return at;
}

/** The tick boxes of the conditions that never take hold, on a sheet's form. */
const proofBox = (sheet: Locator) => sheet.locator("[data-sheet-proof]");
const tick = (sheet: Locator, name: string) => proofBox(sheet).getByRole("checkbox", { name, exact: true });
const ticked = async (sheet: Locator): Promise<string[]> => proofBox(sheet).locator(".pick:has(input:checked) .pick-name").allTextContents();

/**
 * Walter Brask's sheet is filled from the Skeleton's stat block and Prone is ticked by hand, on the page. `looked` is
 * asked while the tick boxes show.
 */
async function sheeted(page: Page, at: At, press: (x: Locator) => Promise<void>, looked: (sheet: Locator) => Promise<void> = async () => {}): Promise<void> {
  const sheet = await openSheet(page, at.worldId, "Walter Brask");
  await sheet.locator(".field").filter({ has: page.locator(".field-label").getByText("Take the numbers from the rule book", { exact: true }) }).locator("input").fill("Skeleton");
  await press(sheet.getByRole("button", { name: /^Skeleton/ }).first());
  const fold = sheet.locator("[data-sheet-damage]");
  await expect(fold.locator(":scope > summary")).toContainText(`Immune to Poison. Vulnerable to Bludgeoning. ${KEPT_OFF}: Exhaustion, Poisoned`);
  if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await press(fold.locator(":scope > summary"));
  // Fifteen conditions, in the book's order, and the stat block's two are ticked.
  await expect(proofBox(sheet).getByRole("checkbox")).toHaveCount(15);
  expect(await ticked(sheet)).toEqual(["Exhaustion", "Poisoned"]);
  await press(tick(sheet, "Prone"));
  expect(await ticked(sheet)).toEqual(["Exhaustion", "Poisoned", "Prone"]);
  await expect(fold.locator(":scope > summary")).toContainText(`${KEPT_OFF}: Exhaustion, Poisoned, Prone`);
  await looked(sheet);
  await press(sheet.getByRole("button", { name: "Save" }));
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-vitals-of="Walter Brask"]')).toContainText(`${KEPT_OFF}: Exhaustion, Poisoned, Prone.`);
  // Opened again, the ticks are as they were saved.
  const again = await openSheet(page, at.worldId, "Walter Brask");
  const reopened = again.locator("[data-sheet-damage]");
  if (!(await reopened.evaluate((el) => (el as HTMLDetailsElement).open))) await press(reopened.locator(":scope > summary"));
  expect(await ticked(again)).toEqual(["Exhaustion", "Poisoned", "Prone"]);
  await press(again.getByRole("button", { name: "Cancel" }));
  await expect(again).toBeHidden();
  await atRest(page);
}

/**
 * The fight: Sam acts first, then Sarah, then Walter Brask and Callum Reyes, whom the app plays. Sam's spell attack
 * is 18 (12 + 3 + 3) and Sarah's maul 17 (12 + 5): both hit the Skeleton's Armor Class of 14.
 */
async function fought(page: Page, request: APIRequestContext, at: At, press: (x: Locator) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  const casting = { ability: "int", level: 5, slots: [4], pact: null, dc: null, attack: null, spells: [{ name: RAY, per: 0, asLevel: 0 }] };
  const sheets = {
    sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 16, initiative: 9 }, attacks: [dagger], casting },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 16, initiative: 6 }, attacks: [maul] },
    callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "callum"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: sheets[who] }));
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
  await expect(turn(page)).toHaveText("Your turn");

  // The ray hits. A Skeleton has Immunity to Poison damage and to the Poisoned condition, which are two things: it
  // takes none of the one and does not have the other. The line says so without being opened.
  await press(button(page, "Cast"));
  await press(spell(page, RAY));
  await press(card(page, "Walter Brask"));
  await expect(refused(page)).toHaveText(NOT_POISONED, { timeout: 15_000 });
  await expect(refused(page)).toBeVisible();
  await expect(lines(page).filter({ hasText: "Walter Brask: hit" })).toHaveCount(1);
  await expect(card(page, "Walter Brask")).not.toContainText(/poisoned/i);
  const cast = diceOf(await stateOf(request, at)).at(-1)!;
  expect(cast.cast!.results[0]!.attack!.hit).toBe(true);
  expect(cast.cast!.results[0]!.stood!.after.hp).toBe(13);
  expect(cast.cast!.own).toContain(NOT_POISONED);
  expect(cast.cast!.off).toEqual([NOT_POISONED]);
  expect(cast.gives ?? []).toEqual([]);
  await looked();

  // Sarah's maul lands with Topple: no saving throw is asked of him, and he stands.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await press(card(page, "Walter Brask"));
  await expect(screen(page).getByText(NOT_PRONE).first()).toBeVisible({ timeout: 15_000 });
  await expect(card(page, "Walter Brask")).not.toContainText("on the ground");
  const blow = diceOf(await stateOf(request, at)).findLast((d) => d.attack?.personId === at.sarah)!;
  expect(blow.attack).toMatchObject({ hit: true, mastery: { name: "Topple", says: NOT_PRONE } });
  expect(blow.attack!.mastery!.save).toBeUndefined();
  expect(diceOf(await stateOf(request, at)).filter((d) => d.check?.personId === at.walter)).toHaveLength(0);

  // The app plays Walter Brask and Callum Reyes, and the fight comes round to Sam. The same ray leaves Callum Reyes Poisoned.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 40_000 });
  await press(button(page, "Cast"));
  await press(spell(page, RAY));
  await press(card(page, "Callum Reyes"));
  await expect(card(page, "Callum Reyes")).toContainText(/poisoned/i, { timeout: 15_000 });
  const second = diceOf(await stateOf(request, at)).at(-1)!;
  expect(second.gives).toMatchObject([{ what: "poisoned", personId: at.callum }]);
  expect(second.cast!.off).toBeUndefined();
  await expect(refused(page)).toHaveCount(1);
}

test("a stat block's Immunity to conditions is on the sheet it fills with a tick box each, and in a fight a spell and a mastery leave nothing on them and say why", async ({ page, request }) => {
  const at = await made(request);
  await sheeted(page, at, (x) => x.click());
  const kept = (await json<RulebookWorldView>(await request.get(`/api/worlds/${at.worldId}/rulebook`))).sheets[at.walter]!;
  expect(kept.vitals!.proof).toEqual(["exhaustion", "poisoned", "prone"]);
  expect(kept.vitals!.immune).toEqual(["Poison"]);
  await fought(page, request, at, (x) => x.click());
});

test("on a phone the same is ticked and pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await made(request);
  const fits = async (part: Locator): Promise<void> => {
    const box = (await part.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  };
  await sheeted(page, at, (x) => x.tap(), async (sheet) => {
    await fits(proofBox(sheet));
    for (const name of ["Blinded", "Exhaustion", "Unconscious"]) {
      const pick = proofBox(sheet).locator(".pick").filter({ hasText: name });
      await fits(pick);
      // A thumb's worth of height.
      expect((await pick.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await fought(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"]) await fits(card(page, name));
    await fits(refused(page));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Magic Weapon (docs/rulebook.md R141). On his turn in a fight Sam, who has a Longsword and a Dagger, picks the
// spell from the screen: it says what the app does with it, and cast with no weapon said it is refused with the
// reason and with nothing spent. With the Longsword chosen it is cast: his card says so, the Longsword's numbers
// are one higher before it is rolled, the Dagger's are as they were, and the blow is rolled with the bonus. At a
// desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const keeps = (page: Page) => screen(page).locator("[data-cast-keeps]");
const choice = (page: Page) => screen(page).locator("[data-cast-choice]");
const weapon = (page: Page, name: string) => screen(page).getByRole("group", { name: "With what" }).getByRole("button", { name: new RegExp(`^${name}`) });
const numbers = (page: Page, name: string) => weapon(page, name).locator("[data-attack-numbers]");
/** The rule book's lines on the screen. */
const lines = (page: Page) => screen(page).locator(".book-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 40 };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const shortbow = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (spells: string[]) => ({ ability: "wis", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const S = "Magic Weapon";
const KEEPS =
  "The weapon it is cast on is a magic weapon for an hour: the app adds 1 to its attack rolls and its damage rolls, 2 with a level 3 to 5 spell slot and 3 with a level 6 or higher one. Cast on nobody, it is on its caster's own weapon. Cast again by the same caster, the first one ends.";
const REFUSED = "Say which weapon of Sam Calloway's Magic Weapon is on: Longsword, Dagger.";
const WHY = "Magic Weapon: +1 to the attack roll and the damage roll.";

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const fightPage = (at: At): string => `/#/world/${at.worldId}/story/${at.storyId}/fight`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const diceOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
const slotsOf = (state: PlayState, id: number): number[] => state.rulebook!.casting!.find((c) => c.personId === id)!.slots.map((s) => s.left);

/** A fight: Sam, who knows Magic Weapon and has two weapons, acts first, then Walter Brask, then Sarah. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from work." },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: { scores: SCORES, proficiency: 2, vitals: { ...vitals, ac: 11, initiative: 9 }, attacks: [longsword, dagger], casting: casting([S]) },
    sarah: { scores: SCORES, proficiency: 2, vitals: { ...vitals, ac: 12, initiative: 0 }, attacks: [shortbow] },
    walter: { scores: SCORES, proficiency: 2, vitals: { ...vitals, ac: 12, initiative: 4 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, {
      data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto("about:blank");
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while something new stands on the screen. */
async function hone(page: Page, request: APIRequestContext, at: At, press: (at: Locator) => Promise<void>, looked: (parts: Locator[]) => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");

  // The Longsword as the sheet has it.
  await press(button(page, "Attack"));
  await expect(numbers(page, "Longsword")).toContainText("+5 to hit, 1d8 + 3 Slashing");

  // The screen says what the app does with the spell before it is cast, and offers the weapons in the scene.
  await press(button(page, "Cast"));
  await press(spell(page, S));
  await expect(keeps(page)).toContainText(KEEPS);
  await expect(choice(page).locator("option")).toHaveText(["Their only weapon", "Dagger", "Longsword", "Shortbow"]);
  await looked([keeps(page), choice(page), button(page, `Cast ${S}`)]);

  // He has two weapons: with none said it is refused with the reason, and the spell slot stays.
  const before = await stateOf(request, at);
  await press(button(page, `Cast ${S}`));
  const refusal = page.getByRole("alert").filter({ hasText: REFUSED });
  await expect(refusal).toBeVisible({ timeout: 15_000 });
  await looked([refusal]);
  const refused = await stateOf(request, at);
  expect(refused.messages).toHaveLength(before.messages.length);
  expect(slotsOf(refused, at.sam)).toEqual([4, 3, 2]);

  // With the Longsword chosen it is cast, and his card says what is on it.
  await choice(page).selectOption("Longsword");
  await press(button(page, `Cast ${S}`));
  const line = lines(page).filter({ hasText: S }).last();
  await expect(line).toContainText("casts Magic Weapon, on their Longsword", { timeout: 15_000 });
  await expect(line).toContainText("Sam Calloway: now magic Longsword, +1.");
  await expect(card(page, "Sam Calloway")).toContainText("magic Longsword, +1");
  await looked([card(page, "Sam Calloway"), line]);
  const cast = await stateOf(request, at);
  expect(slotsOf(cast, at.sam)).toEqual([4, 2, 2]);
  expect(diceOf(cast).at(-1)).toMatchObject({ cast: { spell: S, choice: "Longsword" }, gives: [{ what: "honed", personId: at.sam, word: "Longsword", amount: 1, minutes: 60 }] });
  // What the narrator is given of it.
  expect(cast.messages.findLast((m) => m.dice?.cast)!.text).toBe("Spell. Sam Calloway casts Magic Weapon, on their Longsword.");

  // The Longsword's numbers are one higher before it is rolled; the Dagger's are as they were.
  await press(button(page, "Attack"));
  await expect(numbers(page, "Longsword")).toContainText("+6 to hit, 1d8 + 4 Slashing");
  await expect(numbers(page, "Dagger")).toContainText("+4 to hit, 1d4 + 2 Piercing");
  await looked([weapon(page, "Longsword"), weapon(page, "Dagger")]);

  // And the blow is rolled with it: 12 + 6 against Armor Class 12, and 3 + 4 damage.
  await press(weapon(page, "Longsword"));
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => diceOf(await stateOf(request, at)).at(-1)?.attack?.name, { timeout: 15_000 }).toBe("Longsword");
  const blow = diceOf(await stateOf(request, at)).at(-1)!.attack!;
  expect(blow).toMatchObject({ bonus: 6, hit: true, damage: [{ total: 7 }] });
  expect(blow.because).toContain(WHY);
}

test("Magic Weapon from the screen: refused with no weapon said, and cast on the Longsword it adds to both of its rolls", async ({ page, request }) => {
  const at = await begin(page, request);
  await hone(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await hone(page, request, at, (x) => x.tap(), async (parts) => {
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

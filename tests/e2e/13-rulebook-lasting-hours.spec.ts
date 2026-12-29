import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// A spell that lasts ten minutes or longer is kept past the fight and outside one (docs/rulebook.md R100): Mage Armor
// and Barkskin cast before a fight set the Armor Class an attack rolls against, the Attack screen says that number,
// the fight's screen shows what is on each fighter and Longstrider's ten feet, and a Short Rest ends what lasts an
// hour. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const leftOf = (page: Page, what: string) => page.locator(`[data-left="${what}"]`);
const attack = (page: Page) => page.getByRole("form", { name: "Attack" });

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = (bonus: number) => ({ name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" });
const SPELLS = ["Mage Armor", "Longstrider", "Barkskin"];

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const lastLine = (state: PlayState): DiceRoll => state.messages.flatMap((m) => (m.dice ? [m.dice] : [])).at(-1)!;

/**
 * Sam casts, has a Dexterity of 12 and an Armor Class of 11 with nothing on, and a Dagger at +4. Sarah has an Armor
 * Class of 12 and a Dagger at +1, and acts first in a fight.
 */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const made = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${made.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const at = { ...made, sam: id("Sam Calloway"), sarah: id("Sarah") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "wis", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { scores: { ...SCORES, dex: 12, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 0 }, attacks: [dagger(4)], casting } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger(1)] } }));
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the fight's screen is up. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  const story = storyOf(at);
  const cast = async (spell: string, target: number): Promise<DiceRoll> => lastLine(await json<PlayState>(await request.post(`${story}/book/cast`, { data: { personId: at.sam, spell, targets: [target] } })));

  // No fight is on. Each casting's own line keeps what it leaves, with the minutes it lasts.
  expect((await stateOf(request, at)).rulebook!.acNow).toEqual({ [at.sam]: 11, [at.sarah]: 12 });
  expect((await cast("Mage Armor", at.sam)).gives).toMatchObject([{ what: "ac-base", personId: at.sam, amount: 13, minutes: 480 }]);
  expect((await cast("Longstrider", at.sam)).gives).toMatchObject([{ what: "speed", personId: at.sam, amount: 10, minutes: 60 }]);
  expect((await cast("Barkskin", at.sarah)).gives).toMatchObject([{ what: "ac-least", personId: at.sarah, amount: 17, minutes: 60 }]);
  // 13 and Sam's Dexterity modifier of 1; 17 for Sarah, whose own is lower.
  const before = (await stateOf(request, at)).rulebook!;
  expect(before.acNow).toEqual({ [at.sam]: 14, [at.sarah]: 17 });
  expect(before.lasting!.map((g) => g.source)).toEqual(["Mage Armor", "Longstrider", "Barkskin"]);

  // The Attack screen says the Armor Class the roll will be against, and 12 and 4 miss it.
  await page.reload();
  await finished(page);
  // Under the line the player's own Armor Class is said as it stands now, and the casting's line says the whole sum.
  await expect(page.locator("[data-own-hp]")).toContainText("Armor Class 14.");
  await expect(page.getByText("now base Armor Class 14 (13 + 1 for Dexterity)")).toBeVisible();
  await composer(page).fill("I swing my Dagger at Sarah.");
  await press(page.getByRole("button", { name: "Attack", exact: true }));
  await expect(attack(page).locator("[data-attack-now]")).toHaveText("Sam Calloway attacks Sarah with Dagger");
  await expect(attack(page).locator("[data-attack-sum]")).toContainText("+4 against Armor Class 17");
  await press(page.getByRole("button", { name: "Roll the attack", exact: true }));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-attack]")).toContainText("Sam Calloway misses Sarah with Dagger.");
  expect(lastLine(await stateOf(request, at)).attack).toMatchObject({ ac: 17, hit: false });

  // A fight begins, and Sarah acts first: her 12 and 1 miss Sam's 14.
  await json(await request.post(`${story}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "against", surprised: false }] } }));
  const hers = lastLine(await json<PlayState>(await request.post(`${story}/book/attack`, { data: { personId: at.sarah, targetId: at.sam, attack: "Dagger" } })));
  expect(hers.attack).toMatchObject({ ac: 14, hit: false });
  await json(await request.post(`${story}/book/fight`, { data: { do: "next" } }));

  // The fight's screen shows what was cast before the fight began, and Longstrider's ten feet are in the move.
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("base Armor Class 14 (13 + 1 for Dexterity)");
  await expect(card(page, "Sam Calloway")).toContainText("Speed +10");
  await expect(card(page, "Sarah")).toContainText("Armor Class at least 17");
  await expect(leftOf(page, "Move")).toHaveText("Move 40 feet");
  await looked();

  // An attack from the fight's screen rolls against the 17 too.
  await press(screen(page).getByRole("button", { name: "Attack", exact: true }));
  await press(card(page, "Sarah"));
  await expect(leftOf(page, "Action")).toHaveText("Action used", { timeout: 15_000 });
  expect(lastLine(await stateOf(request, at)).attack).toMatchObject({ personId: at.sam, ac: 17, hit: false });

  // All three outlast the fight. A Short Rest is an hour: Longstrider and Barkskin are over, Mage Armor has seven left.
  const ended = await json<PlayState>(await request.post(`${story}/book/fight`, { data: { do: "end" } }));
  expect(ended.rulebook!.fight).toBeNull();
  expect(ended.rulebook!.acNow).toEqual({ [at.sam]: 14, [at.sarah]: 17 });
  const rested = await json<PlayState>(await request.post(`${story}/book/rest`, { data: { kind: "short", people: [{ personId: at.sam }] } }));
  expect(rested.rulebook!.lasting!.map((g) => g.source)).toEqual(["Mage Armor"]);
  expect(rested.rulebook!.acNow).toEqual({ [at.sam]: 14, [at.sarah]: 12 });
}

test("Mage Armor, Barkskin and Longstrider cast before a fight count in it, and a Short Rest ends the hour-long ones", async ({ page, request }) => {
  const at = await begin(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

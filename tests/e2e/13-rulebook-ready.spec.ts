import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The Ready action (docs/rulebook.md R215). On Sam's turn the fight's screen offers "Ready": he chooses an attack or a
// spell, whom he waits for and what, and his card says he is ready. Walter comes at him on his own turn, and is struck
// before his blow. A spell is cast as it is readied and let go of at whoever set it off. Telling the narrator does the
// same. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const readyButton = (page: Page) => screen(page).locator('[data-grab="ready"]');
const choices = (page: Page) => screen(page).locator("[data-ready-choices]");
const log = (page: Page) => screen(page).locator(".fight-log");

const SCORES = { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = { ability: "int", level: 5, slots: [2, 1], pact: null, dc: null, attack: null, spells: ["Guiding Bolt", "Bless"].map((name) => ({ name, per: 0, asLevel: 0 })) };

/** A fight of Sam against Walter, with no map, and it is Sam's turn. */
async function begin(page: Page, request: APIRequestContext): Promise<void> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const [sam, walter] = [id("Sam Calloway"), id("Walter Brask")];
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: sam, scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [walter], opening: "Sam gets home from a late shift." },
    }),
  );
  const story = `/api/worlds/${world.id}/stories/${storyId}`;
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${world.id}/people/${sam}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger], casting } }));
  await json(await request.put(`/api/worlds/${world.id}/people/${walter}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  const begun = await json<PlayState>(await request.post(`${story}/book/fight`, { data: { do: "start", fighters: [{ personId: sam, side: "with", surprised: false }, { personId: walter, side: "against", surprised: false }] } }));
  expect(begun.rulebook!.fight!.turn).toBe(sam);
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(turn(page)).toContainText("Your turn");
}

const endTurn = (page: Page) => screen(page).locator("[data-end-turn]").click();

for (const phone of [false, true]) {
  test.describe(phone ? "on a phone" : "at a desk", () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("an enemy who comes within reach is struck before their own blow", async ({ page, request }) => {
      await begin(page, request);
      await readyButton(page).click();
      await expect(choices(page).locator("[data-ready-says]")).toHaveText("The first time that happens before Sam Calloway's next turn, they strike at once, for their Reaction.");
      await expect(choices(page).getByLabel("What they do")).toHaveValue("attack/melee/Dagger");
      await expect(choices(page).getByLabel("What they wait for")).toHaveValue("near");
      // Nothing of it runs off the side of the screen.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await choices(page).locator("[data-ready-go]").click();
      await expect(choices(page)).toHaveCount(0);
      await expect(card(page, "Sam Calloway").locator("[data-fighter-ready]")).toHaveAttribute("title", "Ready: Dagger, for when an enemy comes within reach");
      await expect(readyButton(page)).toBeDisabled();

      await endTurn(page);
      // His blow is over as well once it is Sam's turn again.
      await expect(log(page)).toContainText("Round 2");
      const state = await page.evaluate(async () => {
        const [, world, story] = /world\/([^/]+)\/story\/(\d+)/.exec(location.hash)!;
        return (await (await fetch(`/api/worlds/${world}/stories/${story}`)).json()) as PlayState;
      });
      const blows = state.messages.flatMap((m) => (m.dice?.attack ? [[m.dice.attack.who, m.dice.fires !== undefined]] : []));
      expect(blows).toEqual([["Sam Calloway", true], ["Walter Brask", false]]);
      await expect(card(page, "Sam Calloway").locator("[data-fighter-ready]")).toHaveCount(0);
    });
  });
}

test("a spell is cast as it is readied, and let go of at whoever set it off", async ({ page, request }) => {
  await begin(page, request);
  await readyButton(page).click();
  await choices(page).getByLabel("What they do").selectOption("Guiding Bolt");
  await choices(page).getByLabel("Spell slot").selectOption("2");
  await choices(page).getByLabel("Who they wait for").selectOption({ label: "When Walter Brask" });
  await choices(page).getByLabel("What they wait for").selectOption("attacks");
  await expect(choices(page).locator("[data-ready-says]")).toHaveText("Guiding Bolt is cast now, with its spell slot, and held back. The first time that happens before Sam Calloway's next turn, it is let go of, for their Reaction. If it never does, the spell is gone.");
  await choices(page).locator("[data-ready-go]").click();
  await expect(card(page, "Sam Calloway").locator("[data-fighter-ready]")).toHaveAttribute("title", "Ready: Guiding Bolt, for when Walter Brask attacks");
  await endTurn(page);
  await expect(turn(page)).toContainText("Your turn");
  await expect(log(page)).toContainText("Sam Calloway was ready for it, as Walter Brask attacks, and lets go of Guiding Bolt at Walter Brask.");
});

test("told to the narrator, it is the same", async ({ page, request }) => {
  await begin(page, request);
  const box = screen(page).getByLabel("Tell the narrator what you do");
  await box.fill("I ready my dagger for when Walter Brask attacks");
  await box.press("Enter");
  await expect(card(page, "Sam Calloway").locator("[data-fighter-ready]")).toHaveAttribute("title", "Ready: Dagger, for when Walter Brask attacks");
  await expect(readyButton(page)).toBeDisabled();
});

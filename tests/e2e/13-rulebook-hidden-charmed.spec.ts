import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// Charm Person and Invisibility played by the app (docs/rulebook.md R101): cast with no fight on, each is kept on its
// target. Whoever is charmed is refused an attack on the caster, and the app's own turn for them strikes at nobody
// when the caster is all there is. The fight's screen shows both, and the caster's own blow ends both: the hiding with
// the attack roll, the charm with its damage. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const leftOf = (page: Page, what: string) => page.locator(`[data-left="${what}"]`);
const cast = (page: Page) => page.getByRole("form", { name: "Cast" });

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = (bonus: number) => ({ name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" });
const SPELLS = ["Charm Person", "Invisibility"];

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const lastLine = (state: PlayState): DiceRoll => state.messages.flatMap((m) => (m.dice ? [m.dice] : [])).at(-1)!;
const lasting = (state: PlayState): string[] => state.rulebook!.lasting!.map((g) => `${g.who}: ${g.source}`);

/**
 * Sam casts with a spell save DC of 14 and has a Dagger at +4. Sarah has a Wisdom of 10, an Armor Class of 12 and a
 * Dagger at +1, and acts first in a fight.
 */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const made = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${made.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const at = { ...made, sam: id("Sam Calloway"), sarah: id("Sarah") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "wis", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 0 }, attacks: [dagger(4)], casting } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger(1)] } }));
  await page.reload();
  await finished(page);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the fight's screen is up. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  const story = storyOf(at);

  // No fight is on. The Cast screen says what the app keeps of Charm Person, and what it holds the target to.
  await composer(page).fill("I cast Charm Person at Sarah.");
  await press(page.getByRole("button", { name: "Cast", exact: true }));
  await expect(cast(page).locator("[data-cast-now]")).toHaveText("Sam Calloway: Charm Person, at Sarah");
  const keeps = cast(page).locator("[data-cast-keeps]");
  await expect(keeps).toContainText("On a failed saving throw: The target is Charmed for an hour, until whoever did it or someone on their side damages them.");
  await expect(keeps).toContainText("They make the saving throw with Advantage while Sam Calloway's side is fighting them.");
  await expect(keeps).toContainText("While it lasts the app refuses their attacks on Sam Calloway");
  await press(page.getByRole("button", { name: "Cast it", exact: true }));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Sarah's 12 fails against 14, with no Advantage: nobody is fighting her.
  const charmed = await stateOf(request, at);
  expect(lastLine(charmed).cast!.results[0]!.save).toMatchObject({ mode: "normal", success: false });
  expect(lastLine(charmed).gives).toMatchObject([{ what: "charmed", personId: at.sarah, by: at.sam, minutes: 60, allies: true }]);
  expect(lasting(charmed)).toEqual(["Sarah: Charm Person"]);

  // She cannot attack whoever charmed her: the app refuses it, says why, and no line is written.
  const lines = charmed.messages.length;
  const refused = await request.post(`${story}/book/attack`, { data: { personId: at.sarah, targetId: at.sam, attack: "Dagger" } });
  expect(refused.status()).toBe(409);
  expect(((await refused.json()) as { error: string }).error).toBe("Sarah is Charmed by Sam Calloway, and cannot attack them.");
  expect((await stateOf(request, at)).messages).toHaveLength(lines);

  // Invisibility with nobody named is on its caster, who holds it.
  const hidden = await json<PlayState>(await request.post(`${story}/book/cast`, { data: { personId: at.sam, spell: "Invisibility", targets: [] } }));
  expect(lastLine(hidden).gives).toMatchObject([{ what: "invisible", personId: at.sam, minutes: 60, shows: true, spell: "Invisibility" }]);
  expect(lasting(hidden)).toEqual(["Sarah: Charm Person", "Sam Calloway: Invisibility"]);
  expect(hidden.rulebook!.casting!.find((c) => c.personId === at.sam)!.holding).toBe("Invisibility");

  // A fight begins. Unseen, Sam rolls Initiative with Advantage; Sarah still acts first, and the app plays her turn:
  // with only her charmer to strike she strikes at nobody, and the line names no condition.
  const begun = await json<PlayState>(await request.post(`${story}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "against", surprised: false }] } }));
  expect(begun.rulebook!.fight!.fighters.find((f) => f.personId === at.sam)).toMatchObject({ mode: "advantage" });
  expect(begun.rulebook!.fight!.turn).toBe(at.sarah);
  const passed = await json<PlayState>(await request.post(`${story}/book/fight`, { data: { do: "play" } }));
  expect(passed.messages.at(-1)!.text).toContain("Sarah will not raise a hand against Sam Calloway.");
  expect(passed.messages.at(-1)!.text.toLowerCase()).not.toContain("charm");
  expect(passed.messages.flatMap((m) => (m.dice?.attack ? [m.dice.attack.personId] : []))).toEqual([]);
  expect(passed.rulebook!.fight!.turn).toBe(at.sam);

  // The fight's screen shows both, cast before the fight began.
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("invisible");
  await expect(card(page, "Sarah")).toContainText("charmed");
  await looked();

  // Sam's blow is made unseen, with Advantage: 12 and 4 hit her 12. The attack roll ends his hiding and his
  // Concentration with it, and the damage ends her charm. The line says both.
  await press(screen(page).getByRole("button", { name: "Attack", exact: true }));
  await press(card(page, "Sarah"));
  await expect(leftOf(page, "Action")).toHaveText("Action used", { timeout: 15_000 });
  const struck = await stateOf(request, at);
  expect(lastLine(struck).attack).toMatchObject({ personId: at.sam, mode: "advantage", hit: true, lays: "Invisibility ends for Sam Calloway. Charm Person ends on Sarah." });
  expect(struck.messages.at(-1)!.text).toContain("Invisibility ends for Sam Calloway. Charm Person ends on Sarah.");
  expect(lasting(struck)).toEqual([]);
  expect(struck.rulebook!.casting!.find((c) => c.personId === at.sam)!.holding).toBe("");
  await expect(card(page, "Sam Calloway")).not.toContainText("invisible");
  await expect(card(page, "Sarah")).not.toContainText("charmed");

  // Charmed no longer, she attacks him as anyone would: 12 and 1 hit his 11.
  await json(await request.post(`${story}/book/fight`, { data: { do: "next" } }));
  const hers = lastLine(await json<PlayState>(await request.post(`${story}/book/attack`, { data: { personId: at.sarah, targetId: at.sam, attack: "Dagger" } })));
  expect(hers.attack).toMatchObject({ personId: at.sarah, mode: "normal", hit: true });
}

test("Charm Person and Invisibility are kept, hold a charmed person off the caster, and end with the caster's own blow", async ({ page, request }) => {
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

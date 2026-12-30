import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openSheet, openStory, offMap } from "./helpers.ts";

// What a class of levels 1 to 5 still left to the player by hand (docs/rulebook.md R89): a Warlock's Eldritch Smite
// is a tick beside an attack with the pact weapon, Repelling Blast drives back whoever Eldritch Blast hits, and a
// feature that a fight's turn plays says so on the sheet.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
/** The two ticks, by what each says it does. */
const smite = (page: Page) => screen(page).locator('button.fight-choice[title^="Once a turn, on a hit with the pact weapon"]');
const fall = (page: Page) => screen(page).locator('button.fight-choice[title^="With the smite"]');

const SCORES = { str: 10, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 6, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "Pact weapon, made with their Charisma." };
const PICKS = { invocations: ["pact-of-the-blade", "eldritch-smite", "thirsting-blade", "repelling-blast", "agonizing-blast"], "pact-weapon": ["weapon:longsword"], "pact-damage": ["own"] };

async function ids(request: APIRequestContext, worldId: string): Promise<{ sam: number; sarah: number }> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  return { sam: id("Sam Calloway"), sarah: id("Sarah") };
}

/** Sam is a Warlock of level 5 with two Pact Magic slots of level 3, and acts first; Sarah second. */
async function ready(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  const at = await openStory(page, request);
  const { sam, sarah } = await ids(request, at.worldId);
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, {
      data: {
        scores: SCORES,
        proficiency: 3,
        vitals: { ...vitals, hpMax: 90, ac: 15, initiative: 9 },
        attacks: [longsword],
        casting: { ability: "cha", level: 5, slots: [], pact: { count: 2, level: 3 }, spells: [{ name: "Eldritch Blast" }, { name: "Chill Touch" }, { name: "Hex" }] },
        character: { cls: "class:warlock", level: 5, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks: PICKS, cantrips: ["Eldritch Blast", "Chill Touch"], spells: ["Hex"] } },
      },
    }),
  );
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sarah}/sheet`, { data: { vitals: { ...vitals, hpMax: 40, ac: 14, initiative: 8 }, attacks: [{ ...longsword, bonus: 5, rider: "" }] } }));
  await page.reload();
  await finished(page);
  return at;
}

async function blows(page: Page, call: string): Promise<void> {
  await composer(page).fill(`I step into the yard. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
}

test("a Warlock smites with the pact weapon once a turn, the slot is spent, and Eldritch Blast drives its target back", async ({ page, request }) => {
  await ready(page, request);
  await blows(page, "against Ogre; beside Sarah; for a fight in the yard");
  await expect(turn(page)).toHaveText("Your turn");

  // Two ticks beside the attack, neither on by itself: the book has them choose.
  await button(page, "Attack").click();
  await expect(smite(page)).toContainText("Eldritch Smite");
  await expect(smite(page)).toHaveAttribute("aria-pressed", "false");
  await expect(smite(page)).toHaveAttribute("title", /a Pact Magic slot is spent for 4d8 Force damage more/);
  await expect(fall(page)).toContainText("Eldritch Smite: knock them down");
  await smite(page).click();
  await fall(page).click();
  await card(page, "Ogre").click();
  const line = screen(page).locator("[data-attack]").last();
  // The Longsword's 1d8 + 3 and the smite's 4d8, every die a 3.
  await expect(line).toContainText("Sam Calloway hits Ogre with Longsword.");
  await expect(line).toContainText("18 damage.");
  await expect(line).toContainText("Eldritch Smite: 4d8 Force damage more, for a Pact Magic slot of level 3.");
  await expect(line).toContainText("Ogre is knocked to the ground.");
  // The words that say it is the pact weapon are not handed back as something to see to.
  await expect(line).not.toContainText("for you to see to");

  // Thirsting Blade's second attack, with the tick still pressed: the turn has had its smite.
  await card(page, "Ogre").click();
  await expect(screen(page).locator("[data-attack]")).toHaveCount(2);
  await expect(line).toContainText("6 Slashing damage.");
  await expect(line).toContainText("Eldritch Smite was left out: it is once a turn, and this turn has had it.");
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  await button(page, "End turn").click();

  // Round 2: Eldritch Blast's two beams, and the Ogre is driven back from Sam's side.
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Eldritch Blast/ }).click();
  // A spell attack goes at whoever is pressed, at once.
  await card(page, "Ogre").click();
  const cast = screen(page).locator("[data-cast]").last();
  await expect(cast).toContainText("Eldritch Blast");
  await expect(cast).toContainText("Repelling Blast: Ogre is driven 10 feet back.");
});

test("a sheet says what a fight's turn plays, and what of a Warlock's invocations is still the player's", async ({ page, request }) => {
  const at = await openStory(page, request);
  const { sam } = await ids(request, at.worldId);
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const scores = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
  const fighter = { cls: "class:fighter", level: 5, species: null, background: null, choices: { method: "own", scores, subclass: true } };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { scores, vitals: { ...vitals, hpMax: 44, ac: 16, initiative: 2 }, attacks: [longsword], character: fighter } }));
  let sheet = await openSheet(page, at.worldId, "Sam Calloway", { folded: true });
  const gives = sheet.locator("[data-sheet-gives]");
  await expect(gives.locator('[data-gives="Extra Attack"]')).toContainText("Level 5. In a fight's turn.");
  await expect(gives.locator('[data-gives="Action Surge"]')).toContainText("Level 2. Counted, In a fight's turn.");
  await expect(gives.locator('[data-gives="Action Surge"]')).toContainText("for anything but the Magic action");
  await expect(gives).not.toContainText("Yours to call");

  // Made anew as a Warlock: no note is the player's any more, the invocations' among them.
  const warlock = { cls: "class:warlock", level: 5, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks: PICKS } };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { remade: true, scores: SCORES, vitals: { ...vitals, hpMax: 38, ac: 13, initiative: 2 }, attacks: [longsword], character: warlock } }));
  await page.reload();
  sheet = await openSheet(page, at.worldId, "Sam Calloway", { folded: true });
  const note = sheet.locator('[data-gives="Eldritch Invocations"]');
  await expect(note).toContainText("Level 1. Chosen in the steps, In the roll, Counted.");
  await expect(note).toContainText("Lifedrinker is a tick beside an attack with the pact weapon");
  await expect(sheet.locator("[data-sheet-gives]").getByText("Yours to call")).toHaveCount(0);
});

test("on a phone the two ticks fit beside the attack, big enough to press", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request);
  await blows(page, "against Ogre; beside Sarah; for a fight in the yard");
  await expect(turn(page)).toHaveText("Your turn");
  await button(page, "Attack").tap();
  await expect(smite(page)).toBeVisible();
  for (const tick of [smite(page), fall(page)]) {
    const box = (await tick.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await smite(page).tap();
  await card(page, "Ogre").tap();
  await expect(screen(page).locator("[data-attack]").last()).toContainText("18 damage.");
  await context.close();
});

test("a Warlock shares Sarah's senses and casts from Sarah's space", async ({ page, request }) => {
  const at = await ready(page, request);
  const { sam } = await ids(request, at.worldId);
  const picks = { invocations: ["gaze-of-two-minds", "eldritch-spear:eldritch-blast", "agonizing-blast:eldritch-blast", "agonizing-blast:chill-touch", "eldritch-mind"] };
  const casting = { ability: "cha", level: 5, slots: [], pact: { count: 2, level: 3 }, spells: [{ name: "Eldritch Blast" }, { name: "Chill Touch" }] };
  const character = { cls: "class:warlock", level: 5, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks, cantrips: ["Eldritch Blast", "Chill Touch"], spells: [] } };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { remade: true, scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 90, ac: 15, initiative: 9 }, attacks: [longsword], casting, character } }));
  await page.reload();
  await finished(page);
  await blows(page, "against Ogre; beside Sarah; for a fight in the yard");
  await expect(turn(page)).toHaveText("Your turn");
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Eldritch Blast/ }).click();
  await expect(screen(page).locator("[data-cast-through]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button(page, "Features").click();
  await page.locator('[data-action="gaze-of-two-minds"] .use-name').click();
  await page.locator("[data-use-target]").selectOption({ label: "Sarah" });
  await page.locator("[data-use-go]").click();
  await expect(page.locator('[data-left="Bonus Action"]')).toHaveText("Bonus Action used");
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Eldritch Blast/ }).click();
  const through = screen(page).locator("[data-cast-through]");
  await expect(through).toContainText("From Sarah's space");
  await through.click();
  await expect(through).toHaveAttribute("aria-pressed", "true");
  await card(page, "Ogre").click();
  const cast = screen(page).locator("[data-cast]").last();
  await expect(cast).toContainText("Eldritch Blast");
  await expect(cast).toContainText("from Sarah's space");
});

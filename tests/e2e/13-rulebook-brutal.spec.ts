import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, offMap } from "./helpers.ts";

// A Barbarian's Brutal Strike (docs/rulebook.md R96): its effects are ticks of their own beside the attack, and the app
// carries the ticked one out with the hit. A Forceful Blow pushes and can be followed, a Hamstring Blow slows, a
// Staggering Blow puts Disadvantage on the next saving throw, a Sundering Blow adds 5 to somebody else's next attack.
//
// The test server's d20 always comes up 12 and every other die 3.

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 8, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const barbarian = (level: number) => ({
  remade: true,
  scores: SCORES,
  proficiency: level >= 13 ? 5 : 4,
  vitals: { hpMax: 120, ac: 15, speed: 40, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: level, die: 12 } },
  attacks: [longsword],
  character: { cls: "class:barbarian", level, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false } },
});

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const tick = (page: Page, name: string) => screen(page).locator(".fight-choice", { has: page.getByText(name, { exact: true }) });
const blows = (page: Page) => screen(page).locator("[data-attack]");

interface At {
  worldId: string;
  storyId: number;
  sam: number;
}

/** A story played the Full way, with Sam a Barbarian of a level, and a fight against an Ogre that the narrator called. */
async function begin(page: Page, request: APIRequestContext, level: number): Promise<At> {
  const made = await openStory(page, request);
  const state = await json<PlayState>(await request.get(`/api/worlds/${made.worldId}/stories/${made.storyId}`));
  const sam = state.story.playerId;
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${made.worldId}/people/${sam}/sheet`, { data: barbarian(level) }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the yard. This comes to blows: against Ogre; for a fight in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
  await expect(turn(page)).toHaveText("Your turn");
  return { ...made, sam };
}

/** The dice lines of the story, oldest first. */
async function rolls(request: APIRequestContext, at: At): Promise<DiceRoll[]> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  return state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
}

test("a Staggering Blow is a tick beside the attack: the Ogre's next saving throw is rolled with Disadvantage, and a second Brutal Strike in the turn is left out", async ({ page, request }) => {
  const at = await begin(page, request, 13);
  await button(page, "Attack").click();

  // The Brutal Strike and its effects, in the book's order, none of them ticked.
  const names = ["Reckless Attack", "Brutal Strike", "Forceful Blow", "Follow the Forceful Blow", "Hamstring Blow", "Staggering Blow", "Sundering Blow"];
  await expect(screen(page).locator(".fight-choice b").filter({ hasText: /Reckless|Brutal|Blow/ })).toHaveText(names);
  for (const name of names) await expect(tick(page, name)).toHaveAttribute("aria-pressed", "false");
  await expect(tick(page, "Staggering Blow")).toHaveAttribute("title", /Disadvantage on the next saving throw it makes/);

  for (const name of ["Reckless Attack", "Brutal Strike", "Staggering Blow"]) await tick(page, name).click();
  await card(page, "Ogre").click();
  await expect(blows(page).last()).toContainText("Sam Calloway hits Ogre with Longsword", { timeout: 15_000 });

  // 1d8 + 3 and the Brutal Strike's 1d10, on one die: the Advantage of the Reckless Attack was given up for it.
  const first = (await rolls(request, at)).at(-1)!;
  const ogre = first.attack!.targetId;
  expect(first.attack).toMatchObject({ mode: "normal", hit: true, extras: ["reckless-attack", "brutal-strike", "brutal-staggering"] });
  expect(first.attack!.damage.map((d) => `${d.total} ${d.kind}`)).toEqual(["6 Slashing", "3 Slashing"]);
  expect(first.attack!.because).toContain("Brutal Strike: 1d10 more, with a Staggering Blow.");
  expect(first.gives!.map((g) => [g.what, g.until])).toEqual([
    ["staggered", "fight"],
    ["addled", "start"],
  ]);
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  expect(state.messages.at(-1)!.text).toContain("Staggering Blow: Ogre has Disadvantage on their next saving throw, and makes no Opportunity Attack until Sam Calloway's next turn.");
  // The fight's own line tells it, and the Ogre's card says what is on them.
  await expect(blows(page).last()).toContainText("Staggering Blow: Ogre has Disadvantage on their next saving throw, and makes no Opportunity Attack until Sam Calloway's next turn.");
  await expect(card(page, "Ogre")).toContainText("next saving throw worse");
  await expect(card(page, "Ogre")).toContainText("no Opportunity Attack");

  // The second attack of the turn, with the ticks still pressed and one more: a Brutal Strike is once a turn, and its effects go with it.
  await button(page, "Attack").click();
  await expect(tick(page, "Brutal Strike")).toHaveAttribute("aria-pressed", "true");
  await expect(tick(page, "Staggering Blow")).toHaveAttribute("aria-pressed", "true");
  await tick(page, "Sundering Blow").click();
  await card(page, "Ogre").click();
  await expect(blows(page)).toHaveCount(2, { timeout: 15_000 });
  const second = (await rolls(request, at)).at(-1)!;
  expect(second.attack!.because).toContain("Brutal Strike was left out: it is once a turn, and this turn has had it.");
  expect(second.attack!.damage.map((d) => d.kind)).toEqual(["Slashing"]);
  expect(second.gives).toBeUndefined();

  // The Ogre's next saving throw has the Disadvantage and uses it up; the one after is rolled as ever.
  const save = async (): Promise<DiceRoll> => {
    await json(await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/check`, { data: { personId: ogre, kind: "save", ability: "wis", dc: 10 } }));
    return (await rolls(request, at)).at(-1)!;
  };
  const staggered = await save();
  expect(staggered.check).toMatchObject({ mode: "disadvantage" });
  expect(staggered.check!.because).toContain("Staggering Blow: Disadvantage on their next saving throw.");
  expect((await save()).check!.mode).toBe("normal");
});

test("a Forceful Blow drives the Ogre back and the Barbarian follows; a Barbarian of level 9 has no Staggering or Sundering Blow", async ({ page, request }) => {
  const at = await begin(page, request, 9);
  await button(page, "Attack").click();
  await expect(tick(page, "Staggering Blow")).toHaveCount(0);
  await expect(tick(page, "Sundering Blow")).toHaveCount(0);
  await expect(tick(page, "Brutal Strike")).toHaveAttribute("title", /One effect can go with it: tick it below\.$/);
  for (const name of ["Reckless Attack", "Brutal Strike", "Forceful Blow", "Follow the Forceful Blow"]) await tick(page, name).click();
  await card(page, "Ogre").click();
  await expect(blows(page).last()).toContainText("Sam Calloway hits Ogre with Longsword", { timeout: 15_000 });

  const blow = (await rolls(request, at)).at(-1)!;
  const ogre = blow.attack!.targetId;
  expect(blow.attack!.extras).toEqual(["reckless-attack", "brutal-strike", "brutal-forceful", "brutal-follow"]);
  // Pushed, the Ogre stands beside nobody; the Barbarian who follows stands beside it again.
  expect(blow.away).toEqual([{ personId: ogre, feet: 15 }, { personId: at.sam, near: ogre }]);
  expect(blow.gives).toBeUndefined();
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  expect(state.messages.at(-1)!.text).toContain("Forceful Blow: Ogre is driven 15 feet back. Sam Calloway goes straight after them and stands beside them again, and nobody gets an Opportunity Attack for it.");
  await expect(blows(page).last()).toContainText("Forceful Blow: Ogre is driven 15 feet back. Sam Calloway goes straight after them and stands beside them again");
});

test("on a phone the effects are pressed with a thumb, and nothing runs off the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request, 17);
  await button(page, "Attack").tap();
  for (const name of ["Brutal Strike", "Forceful Blow", "Follow the Forceful Blow", "Hamstring Blow", "Staggering Blow", "Sundering Blow"]) {
    const part = tick(page, name);
    await part.scrollIntoViewIfNeeded();
    expect((await part.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Two different effects at level 17.
  for (const name of ["Reckless Attack", "Brutal Strike", "Hamstring Blow", "Sundering Blow"]) {
    await tick(page, name).scrollIntoViewIfNeeded();
    await tick(page, name).tap();
    await expect(tick(page, name)).toHaveAttribute("aria-pressed", "true");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await card(page, "Ogre").scrollIntoViewIfNeeded();
  await card(page, "Ogre").tap();
  await expect(blows(page).last()).toContainText("Sam Calloway hits Ogre with Longsword", { timeout: 15_000 });
  const blow = (await rolls(request, at)).at(-1)!;
  expect(blow.attack!.extras).toEqual(["reckless-attack", "brutal-strike", "brutal-hamstring", "brutal-sundering"]);
  // 1d8 + 3, and 2d10 from level 17.
  expect(blow.attack!.damage.map((d) => `${d.total} ${d.kind}`)).toEqual(["6 Slashing", "6 Slashing"]);
  expect(blow.gives!.map((g) => [g.what, g.amount])).toEqual([
    ["speed", -15],
    ["sundered", 5],
  ]);
  await expect(card(page, "Ogre")).toContainText("next attack against them +5");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

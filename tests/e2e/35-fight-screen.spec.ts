import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, setNarratorModel, offMap } from "./helpers.ts";

// A fight's own screen: the narrator calls it, the red goes across, and the
// fight is fought there and told in short when the story is back.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });

const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const bow = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };

/** Sam acts first and Sarah second. Whoever is brought in comes after them. */
async function ready(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "wis", level: 1, slots: [2, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Sacred Flame", per: null }, { name: "Cure Wounds", per: null }] };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${id("Sam Calloway")}/sheet`, { data: { vitals: { ...vitals, hpMax: 24, ac: 15, initiative: 9 }, attacks: [longsword, bow] } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 16, ac: 14, initiative: 8 }, attacks: [longsword], casting } }));
  await page.reload();
  await finished(page);
  return at;
}

async function blows(page: Page, call: string, onMap = false): Promise<void> {
  await composer(page).fill(`I step into the yard. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  if (!onMap) await offMap(page);
}

/**
 * The red is gone in a third of a second, which a slow computer can look past: the page itself notes that it came, and
 * whether the fight's screen was up by then.
 */
async function noteRed(page: Page): Promise<void> {
  await page.evaluate(() => {
    delete document.body.dataset.red;
    const seen = new MutationObserver(() => {
      if (!document.querySelector('.wipe[data-wipe="cover"]')) return;
      document.body.dataset.red = document.querySelector("[data-fight-screen]") ? "after" : "before";
      seen.disconnect();
    });
    seen.observe(document.body, { childList: true, subtree: true });
  });
}
const red = (page: Page): Promise<string | undefined> => page.evaluate(() => document.body.dataset.red);

test("the narrator calls a fight, the red leads to its screen, it is fought there, and one short telling comes back", async ({ page, request }) => {
  await ready(page, request);
  await composer(page).fill("I step into the yard. This comes to blows: against Goblin Warrior x2; beside Sarah; for an ambush in the yard.");
  // Red, not a jump: the slab is on its way across before the page changes.
  await noteRed(page);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  expect(await red(page)).toBe("before");
  await offMap(page);
  await expect(page).toHaveURL(/\/fight$/);
  await expect(screen(page).getByRole("heading", { level: 1 })).toHaveText("An ambush in the yard");
  await expect(screen(page)).not.toContainText("<fight");

  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Goblin Warrior 2")).toContainText("Unhurt");
  await expect(card(page, "Sam Calloway")).toContainText("24 of 24");

  // Press the move, then whom it is for.
  await button(page, "Attack").click();
  await expect(screen(page).getByRole("button", { name: /^Longsword/ })).toHaveAttribute("aria-pressed", "true");
  await card(page, "Goblin Warrior").click();
  await expect(card(page, "Goblin Warrior")).toContainText(/hurt/i);
  await expect(screen(page).locator("[data-attack]").last()).toContainText("Sam Calloway hits Goblin Warrior with Longsword. 6 Slashing damage. Goblin Warrior is badly hurt.");
  // Taken back, the goblin is whole again.
  await button(page, "Take it back").click();
  await expect(card(page, "Goblin Warrior")).toContainText("Unhurt");
  await card(page, "Goblin Warrior").click();
  await expect(card(page, "Goblin Warrior")).toContainText(/hurt/i);
  await button(page, "End turn").click();

  // Sarah is told whom to go for, agrees, and does when her turn is left to her.
  await expect(turn(page)).toHaveText("Sarah's turn");
  await screen(page).getByLabel("Tell the narrator what you do").fill("Sarah, take Goblin Warrior 2!");
  await button(page, "Say it to your team instead").click();
  await expect(screen(page).locator("[data-fight-said]")).toContainText("On Goblin Warrior 2!");
  await expect(screen(page).getByLabel("Tell the narrator what you do")).toHaveValue("");
  await button(page, "Let them decide").click();
  await expect(card(page, "Goblin Warrior 2")).toContainText(/hurt/i);

  // The goblins play their own turns, one after the other, and it is yours again.
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  await expect(screen(page).locator(".fight-count")).toHaveText("Round 2");
  await expect(card(page, "Sam Calloway")).not.toContainText("24 of 24");

  // Till nobody is left against you.
  await card(page, "Goblin Warrior").click();
  await expect(card(page, "Goblin Warrior")).toContainText("Dead");
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  await card(page, "Goblin Warrior 2").click();
  await expect(turn(page)).toHaveText("It is over");
  await noteRed(page);
  await button(page, "Back to the story").click();
  await expect(page).not.toHaveURL(/\/fight$/);
  await expect.poll(() => red(page)).toBe("after");

  // One telling stands for all of it, with the blows kept underneath.
  const fought = page.locator("[data-fought]");
  await expect(fought).toHaveAttribute("data-fought", "won");
  await expect(page.locator(".transcript-inner > [data-attack]")).toHaveCount(0);
  await fought.getByText("Blow by blow").click();
  await expect(fought.locator("[data-attack]").first()).toBeVisible();

  // Undo puts the fight back on, and the story goes back to it.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(turn(page)).toHaveText("It is over");
});

test("a spell is aimed the same way, and a fight can be ended in your own words", async ({ page, request }) => {
  await ready(page, request);
  await blows(page, "against Wolf; beside Sarah; for wolves");
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Cure Wounds/ }).click();
  await expect(button(page, "Cast Cure Wounds")).toBeDisabled();
  await card(page, "Sam Calloway").click();
  await button(page, "Cast Cure Wounds").click();
  await expect(screen(page).locator("[data-cast]")).toContainText("Cure Wounds");
  await expect(button(page, "End turn")).toHaveClass(/btn-primary/);

  await button(page, "End the fight").click();
  await screen(page).getByLabel(/How did it end/).fill("We backed out through the gate and barred it.");
  await button(page, "We got away").click();
  await expect(page.locator("[data-fought]")).toContainText("We backed out through the gate and barred it.");
  await expect(page.locator("[data-fought]")).toHaveAttribute("data-fought", "fled");
});

test("the narrator is told what no button is for, and a fallen teammate is helped", async ({ page, request }) => {
  const { worldId, storyId } = await ready(page, request);
  await blows(page, "against Goblin Warrior x2; beside Sarah; for an ambush in the yard");
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const tell = screen(page).getByLabel("Tell the narrator what you do");

  await tell.fill("I get behind the cart");
  await tell.press("Enter");
  await expect(card(page, "Sam Calloway")).toContainText("behind the cart");
  await expect(tell).toHaveValue("");
  await expect(screen(page).locator('[data-left="Move"]')).toContainText("15 feet");

  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 16, ac: 14, initiative: 8, deathSaves: true }, attacks: [longsword] } }));
  // With the only teammate down, the box is still there, and it helps her.
  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/hp`, { data: { personId: id("Sarah"), action: "damage", amount: 16, kind: "" } }));
  await expect(card(page, "Sarah")).not.toContainText("16 of 16");
  await tell.fill("I give Sarah first aid");
  await expect(button(page, "Say it to your team instead")).toHaveCount(0);
  await button(page, "Tell").click();
  await expect(screen(page).locator("[data-fight-told]").last()).toContainText("Only healing would wake Sarah.");
  await button(page, "Take it back").click();
  await expect(screen(page).getByText("Only healing would wake Sarah.")).toHaveCount(0);
  await expect(card(page, "Sam Calloway")).toContainText("behind the cart");
});

test("a fight that is left stands where it was, and the story has the way back", async ({ page, request }) => {
  const { worldId, storyId } = await ready(page, request);
  await blows(page, "against Goblin Warrior; beside Sarah; for a brawl", true);
  await screen(page).getByRole("link", { name: "The story" }).click();
  await expect(page.locator("[data-fight-now]")).toHaveText("Fight, round 1. Sam Calloway's turn.");
  // Opened afresh, the story stays the story.
  await page.reload();
  await expect(page.locator("[data-fight-now]")).toBeVisible();
  await page.getByRole("link", { name: "Back to the fight" }).click();
  await expect(turn(page)).toHaveText("Your turn");

  // Undone from the story, the call waits on a card, and can be let go.
  await screen(page).getByRole("link", { name: "The story" }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  const call = page.locator("[data-fight-call]");
  await expect(call).toContainText("A brawl. Against you: Goblin Warrior.");
  await call.getByRole("button", { name: "No fight" }).click();
  await expect(call).toHaveCount(0);
  // The fight's address with none on leads back to the story.
  await page.goto(`/#/world/${worldId}/story/${storyId}/fight`);
  await expect(composer(page)).toBeVisible();
});

test("nobody answers and nobody tells it: the fight goes on, and the app tells it itself", async ({ page, request }) => {
  await ready(page, request);
  await blows(page, "against Goblin Warrior; beside Sarah; for a brawl");
  await setNarratorModel(request, "stand-in-unreadable-notes");
  try {
    await screen(page).getByLabel("Tell the narrator what you do").fill("Anyone?");
    await button(page, "Say it to your team instead").click();
    await expect(page.getByText("Nobody answered over the noise.", { exact: false })).toBeVisible();
    await expect(screen(page).getByLabel("Tell the narrator what you do")).toHaveValue("Anyone?");
    await button(page, "End the fight").click();
    await button(page, "We talked it down").click();
    await expect(page.locator("[data-fought]")).toContainText("Sam Calloway");
  } finally {
    await setNarratorModel(request, "");
  }
});

test("on a phone everything is on the one screen, big enough to press, and nothing runs off the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request);
  await blows(page, "against Goblin Warrior x4; beside Sarah; for an ambush in the yard");
  await expect(turn(page)).toHaveText("Your turn");
  await button(page, "Attack").tap();
  const small = await screen(page).evaluate((el) =>
    [...el.querySelectorAll("button, input, select")].filter((b) => b.getClientRects().length > 0 && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent || b.getAttribute("aria-label")),
  );
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await card(page, "Goblin Warrior 3").tap();
  await expect(card(page, "Goblin Warrior 3")).toContainText(/hurt/i);
  await context.close();
});

/** Sam is given a class and a level, beside what is on the sheet already. */
async function classed(page: Page, request: APIRequestContext, worldId: string, cls: string, level: number): Promise<void> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  const scores = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
  const character = { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores, subclass: true } };
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { scores, vitals: { ...vitals, hpMax: 90, ac: 10, initiative: 9 }, attacks: [longsword], character } }));
  await page.reload();
  await finished(page);
}

test("a Rogue runs for the Bonus Action, and what the turn has no room for says so", async ({ page, request }) => {
  const { worldId } = await ready(page, request);
  await classed(page, request, worldId, "rogue", 3);
  await blows(page, "against Goblin Warrior; beside Sarah; for an ambush in the yard");
  await expect(page.locator('[data-left="Move"]')).toHaveText("Move 30 feet");
  await button(page, "Features").click();
  await page.locator('[data-action="cunning-action"] .use-name').click();
  await expect(page.locator("[data-use-choice] option")).toHaveText(["Dash", "Disengage"]);
  await page.locator("[data-use-go]").click();
  await expect(page.locator('[data-left="Move"]')).toHaveText("Move 60 feet");
  await expect(page.locator('[data-left="Bonus Action"]')).toHaveText("Bonus Action used");
  await expect(page.locator('[data-action="steady-aim"]')).toContainText("Their Bonus Action is used this turn.");
});

test("a Berserker is offered a blow back at whoever hurt them", async ({ page, request }) => {
  const { worldId } = await ready(page, request);
  await classed(page, request, worldId, "barbarian", 10);
  await blows(page, "against Goblin Warrior; for a brawl in the yard");
  await expect(page.locator("[data-strike-back]")).toHaveCount(0);
  await button(page, "End turn").click();
  const back = page.locator("[data-strike-back]").getByRole("button", { name: "Strike back at Goblin Warrior" });
  await back.click({ timeout: 15_000 });
  await expect(back).toHaveCount(0);
  await expect(card(page, "Goblin Warrior")).not.toContainText(/unhurt/i);
});

test("the cards say who is within reach, and walking away from them costs a blow", async ({ page, request }) => {
  const { worldId } = await ready(page, request);
  const people = (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people;
  // Enough hit points that nobody can fall before the end of it.
  for (const name of ["Sam Calloway", "Sarah"]) {
    const id = people.find((p) => p.name === name)!.id;
    await json(await request.put(`/api/worlds/${worldId}/people/${id}/sheet`, { data: { vitals: { ...vitals, hpMax: 90, ac: 14, initiative: name === "Sarah" ? 8 : 9, deathSaves: true }, attacks: [longsword] } }));
  }
  await blows(page, "against Bandit Captain; beside Sarah; for an ambush in the yard");
  await button(page, "Attack").click();
  await card(page, "Bandit Captain").click();
  await expect(card(page, "Bandit Captain")).toContainText("within reach");
  const tell = screen(page).getByLabel("Tell the narrator what you do");
  await tell.fill("I get behind the cart");
  await tell.press("Enter");
  await expect(screen(page).getByText("An Opportunity Attack, as Sam Calloway leaves their reach.").first()).toBeVisible();
  await expect(card(page, "Bandit Captain")).not.toContainText("within reach");
  await expect(card(page, "Sam Calloway")).toContainText("behind the cart");
  // Two attacks on its own turn: a Bandit Captain's Multiattack.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  const blowsBefore = await screen(page).getByText(/^Bandit Captain (hits|misses|lands)/).count();
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  await expect(screen(page).getByText(/^Bandit Captain (hits|misses|lands)/)).toHaveCount(blowsBefore + 2);
});

test("somebody is grabbed, shoved to the ground and let go, and a crab's grip is got out of", async ({ page, request }) => {
  const { worldId } = await ready(page, request);
  const people = (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people;
  const sam = people.find((p) => p.name === "Sam Calloway")!.id;
  const scores = { str: 20, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
  const greatsword = { ...longsword, name: "Greatsword" };
  const character = { cls: "class:fighter", level: 5, species: null, background: null, choices: { method: "own", scores, subclass: true } };
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { scores, proficiency: 3, vitals: { ...vitals, hpMax: 90, ac: 10, initiative: 9 }, attacks: [longsword, greatsword], character } }));
  await page.reload();
  await finished(page);
  await blows(page, "against Giant Crab; for a brawl on the shore");

  await button(page, "Attack").click();
  await screen(page).locator('[data-grab="grapple"]').click();
  await expect(screen(page)).toContainText("Press whom to grab.");
  await card(page, "Giant Crab").click();
  await expect(card(page, "Giant Crab")).toContainText("held by Sam Calloway");
  await expect(screen(page)).toContainText("Giant Crab is held, and cannot move away.");
  await expect(page.locator('[data-left="Action"]')).toContainText("1 attack left");

  // One hand is on the crab: a sword for two is not to be had, and the shove takes the attack that was left.
  await button(page, "Attack").click();
  await expect(screen(page).getByRole("button", { name: /^Greatsword/ })).toBeDisabled();
  await expect(screen(page).getByRole("button", { name: /^Longsword/ })).toBeEnabled();
  await screen(page).locator('[data-grab="prone"]').click();
  await card(page, "Giant Crab").click();
  await expect(card(page, "Giant Crab")).toContainText("on the ground");
  await expect(page.locator('[data-left="Action"]')).toContainText("used");

  await button(page, "Let go of Giant Crab").click();
  await expect(card(page, "Giant Crab")).not.toContainText("held");

  // The crab's claw takes hold by itself, and getting out of it takes the action.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toContainText("held by Giant Crab");
  await expect(page.locator('[data-left="Move"]')).toContainText("used");
  await button(page, "Get free of Giant Crab").click();
  await expect(card(page, "Sam Calloway")).not.toContainText("held");
  await expect(page.locator('[data-left="Action"]')).toContainText("used");
});

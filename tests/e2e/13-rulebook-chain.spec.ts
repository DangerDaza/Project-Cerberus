import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, offMap } from "./helpers.ts";

// A Warlock's familiar that attacks (docs/rulebook.md R92): in the Warlock's turn its attack is listed after their own,
// takes the place of one of theirs or their Bonus Action, deals Radiant damage when ticked, and when an enemy hits it
// the Warlock's Reaction is offered.
//
// The test server's d20 always comes up 12 and every other die 3.

const FAMILIAR = "Sam Calloway's familiar";
const SCORES = { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 16 };
const vitals = { hpMax: 40, ac: 13, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: false };
const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
const picks = { invocations: ["pact-of-the-chain", "investment-of-the-chain-master", "agonizing-blast"] };
const WARLOCK = {
  remade: true,
  scores: SCORES,
  proficiency: 3,
  vitals,
  attacks: [fists],
  casting: { ability: "cha", level: 5, slots: [], pact: { count: 2, level: 3 }, spells: [{ name: "Eldritch Blast" }, { name: "Hex" }, { name: "Find Familiar", per: -1 }] },
  character: { cls: "class:warlock", level: 5, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks, cantrips: ["Eldritch Blast"], spells: ["Hex"] } },
};

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const withWhat = (page: Page) => screen(page).getByRole("group", { name: "With what" });
const sting = (page: Page) => withWhat(page).locator(`[data-companion-attack="${FAMILIAR}"]`, { hasText: "Sting" });

interface At {
  worldId: string;
  storyId: number;
  sam: number;
}

/** A story played the Full way: Sam a Warlock of level 5 with both invocations, his familiar an Imp, and a fight against an Ogre begun. */
async function fight(page: Page, request: APIRequestContext): Promise<At> {
  const made = await openStory(page, request);
  const state = await json<PlayState>(await request.get(`/api/worlds/${made.worldId}/stories/${made.storyId}`));
  const sam = state.story.playerId;
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${made.worldId}/people/${sam}/sheet`, { data: WARLOCK }));
  await json(await request.post(`/api/worlds/${made.worldId}/stories/${made.storyId}/book/cast`, { data: { personId: sam, spell: "Find Familiar", choice: "Imp", targets: [] } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the yard. This comes to blows: against Ogre; for a fight in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
  await expect(card(page, FAMILIAR)).toBeVisible();
  await expect(turn(page)).toHaveText("Your turn");
  return { ...made, sam };
}

/** The dice lines of the story, oldest first. */
async function rolls(request: APIRequestContext, at: At): Promise<DiceRoll[]> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  return state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
}

test("a Chain Warlock's familiar attacks in their turn, both ways, and their Reaction answers a hit on it", async ({ page, request }) => {
  const at = await fight(page, request);

  // Its attack is listed after the Warlock's own, with what Investment of the Chain Master adds beside it.
  await button(page, "Attack").click();
  await expect(withWhat(page).locator(`[data-companion-attack="${FAMILIAR}"] b`)).toHaveText([`${FAMILIAR}: Sting`, `${FAMILIAR}: Unarmed Strike`]);
  await sting(page).click();
  const quick = screen(page).locator(".fight-choice", { hasText: "Quick Attack" });
  const turned = screen(page).locator(".fight-choice", { hasText: "Necrotic or Radiant" });
  await expect(quick).toHaveAttribute("aria-pressed", "false");
  await expect(turned).toHaveAttribute("aria-pressed", "false");
  await turned.click();
  await screen(page).getByLabel("Necrotic or Radiant: the damage").selectOption("Radiant");
  await card(page, "Ogre").click();
  const blows = screen(page).locator("[data-attack]");
  await expect(blows.last()).toContainText(`${FAMILIAR} hits Ogre with Sting`, { timeout: 15_000 });

  // One of Sam's attacks and the familiar's Reaction paid for it, and its Piercing damage was dealt as Radiant.
  const first = (await rolls(request, at)).at(-1)!;
  expect(first.spends).toMatchObject({ personId: at.sam, costs: ["attack"], to: { reaction: true } });
  expect(first.attack!.damage.map((d) => d.kind)).toEqual(["Radiant", "Poison"]);
  expect(first.attack!.because).toContain(`Pact of the Chain: ${FAMILIAR} attacks in place of one of Sam Calloway's attacks, with its Reaction.`);
  expect(first.attack!.because).toContain("Investment of the Chain Master: its damage is dealt as Radiant.");

  // Sam's action is used. A Quick Attack is still there, for the Bonus Action, and is ticked by itself.
  await expect(screen(page).locator(".fight-turn")).toContainText(`The action is used. ${FAMILIAR} can still strike.`);
  await button(page, "Attack").click();
  await expect(quick).toHaveAttribute("aria-pressed", "true");
  await card(page, "Ogre").click();
  await expect(blows).toHaveCount(2, { timeout: 15_000 });
  const second = (await rolls(request, at)).at(-1)!;
  expect(second.spends).toEqual({ personId: at.sam, costs: ["bonus"] });
  expect(second.attack!.because).toContain(`Quick Attack: ${FAMILIAR} attacks on Sam Calloway's word, for their Bonus Action.`);
  await expect(button(page, "Attack")).toBeDisabled();

  // On its own turn it makes no attack. Then the Ogre turns on what stung it, and the hit waits for Sam's Reaction.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText(`${FAMILIAR}'s turn`);
  await expect(button(page, "Attack")).toBeDisabled();
  await button(page, "End turn").click();
  const offer = screen(page).locator("[data-fight-answer]");
  await expect(offer).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Ogre's turn");
  const lend = offer.locator('[data-answer="chain-resistance"]');
  await expect(lend).toHaveText(/^Investment of the Chain MasterSam Calloway's familiar would have Resistance against its \d+ damage, which halves it\.$/);
  const hit = (await rolls(request, at)).at(-1)!;
  const whole = hit.book?.type === "damage" ? hit.book.taken : 0;
  expect(whole).toBeGreaterThan(1);
  await lend.click();
  await expect(offer).toHaveCount(0);
  await expect(blows.last()).toContainText("Investment of the Chain Master answered it.", { timeout: 15_000 });
  const again = (await rolls(request, at)).filter((r) => r.attack?.targetId === hit.attack!.targetId).at(-1)!;
  expect(again.answered).toBe("Investment of the Chain Master");
  expect(again.book).toMatchObject({ type: "damage", amount: whole, taken: Math.floor(whole / 2) });
});

test("on a phone the familiar's attack and its ticks are pressed with a thumb, and nothing runs off the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await fight(page, request);
  await button(page, "Attack").tap();
  await sting(page).tap();
  const quick = screen(page).locator(".fight-choice", { hasText: "Quick Attack" });
  for (const part of [sting(page), quick, screen(page).locator(".fight-choice", { hasText: "Necrotic or Radiant" })]) {
    await part.scrollIntoViewIfNeeded();
    expect((await part.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await quick.tap();
  await expect(quick).toHaveAttribute("aria-pressed", "true");
  await card(page, "Ogre").tap();
  await expect(screen(page).locator("[data-attack]").last()).toContainText(`${FAMILIAR} hits Ogre with Sting`, { timeout: 15_000 });
  const blow = (await rolls(request, at)).at(-1)!;
  expect(blow.spends).toEqual({ personId: at.sam, costs: ["bonus"] });
  // Sam's own action is still there.
  await expect(button(page, "Attack")).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, offMap } from "./helpers.ts";

// The two Eldritch Invocations of level 9 the app plays itself (docs/rulebook.md R93). Lifedrinker is two ticks beside
// an attack with the pact weapon: a die of damage in a type that is chosen, and a Hit Point Die spent to heal on the
// same line. Gift of the Protectors is under Features: a name is written on the page, and the blow that would bring
// whoever is on it to 0 Hit Points leaves them at 1.
//
// The test server's d20 always comes up 12 and every other die 3.

const SCORES = { str: 10, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "Pact weapon, made with their Charisma." };
const picks = { invocations: ["pact-of-the-blade", "lifedrinker", "thirsting-blade", "pact-of-the-tome", "gift-of-the-protectors"], "pact-weapon": ["weapon:longsword"], "pact-damage": ["own"] };
const WARLOCK = {
  remade: true,
  scores: SCORES,
  proficiency: 4,
  vitals: { hpMax: 60, ac: 13, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 9, die: 8 } },
  attacks: [longsword],
  casting: { ability: "cha", level: 9, slots: [], pact: { count: 2, level: 5 }, spells: [{ name: "Eldritch Blast" }, { name: "Hex" }] },
  character: { cls: "class:warlock", level: 9, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks, cantrips: ["Eldritch Blast"], spells: ["Hex"] } },
};
const FRIEND = { vitals: { hpMax: 20, ac: 12, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true } };

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const tick = (page: Page, name: string) => screen(page).locator(".fight-choice", { has: page.getByText(name, { exact: true }) });
const bookLines = (page: Page) => page.locator(".book-line");
const uses = (page: Page) => page.getByRole("group", { name: "Class features" });

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

/** A story played the Full way: Sam a Warlock of level 9 with both invocations, 20 Hit Points down; Sarah beside them with 20 Hit Points. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const made = await openStory(page, request);
  const state = await json<PlayState>(await request.get(`/api/worlds/${made.worldId}/stories/${made.storyId}`));
  const sam = state.story.playerId;
  const sarah = state.people.find((p) => p.name === "Sarah")!.id;
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${made.worldId}/people/${sam}/sheet`, { data: WARLOCK }));
  await json(await request.put(`/api/worlds/${made.worldId}/people/${sarah}/sheet`, { data: FRIEND }));
  await json(await request.post(`/api/worlds/${made.worldId}/stories/${made.storyId}/book/hp`, { data: { personId: sam, action: "damage", amount: 20 } }));
  await page.reload();
  await finished(page);
  return { ...made, sam, sarah };
}

/** The story read afresh, so that whichever screen was open is closed. */
async function afresh(page: Page): Promise<void> {
  await page.reload();
  await finished(page);
}

async function fight(page: Page): Promise<void> {
  await composer(page).fill("I step into the yard. This comes to blows: against Ogre; for a fight in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
  await expect(turn(page)).toHaveText("Your turn");
}

/** The dice lines of the story, oldest first. */
async function rolls(request: APIRequestContext, at: At): Promise<DiceRoll[]> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  return state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
}

test("a name is written on the page under Features, and the blow that would drop them leaves them at 1 Hit Point, once", async ({ page, request }) => {
  const at = await begin(page, request);
  const hurt = (amount: number) => request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/hp`, { data: { personId: at.sarah, action: "damage", amount } });

  // The page's magic is counted, and with no name on it there is nothing to erase.
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses(page).locator('[data-counted="gift-of-the-protectors"] b')).toHaveText(/^1 of 1/);
  await expect(uses(page).locator('[data-action="page-erase"]')).toContainText("No name is on the page.");
  await uses(page).locator('[data-action="page-write"] .use-name').click();
  await expect(uses(page).locator("[data-use-says]")).toHaveText("With the action of whoever writes it: their name goes on the page of the Book of Shadows, which holds 3 names.");
  await uses(page).locator("[data-use-target]").selectOption({ label: "Sarah" });
  await uses(page).locator("[data-use-go]").click();
  await expect(bookLines(page).last()).toContainText("Sarah writes their name on a page of Sam Calloway's Book of Shadows.");
  await expect(bookLines(page).last()).toContainText("On the page now: Sarah (1 of 3).");

  // 25 damage against 20 Hit Points is not Massive Damage: Sarah is left at 1, and the line says whose book held her.
  await json(await hurt(25));
  await afresh(page);
  await expect(bookLines(page).last()).toContainText("It should have brought Sarah down, and it does not: their name is written in Sam Calloway's Book of Shadows, and its magic holds them at the last of their strength, once until Sam Calloway has had a long rest.");
  await expect(bookLines(page).last().locator(".book-numbers")).toContainText("Gift of the Protectors: 1 Hit Point instead of 0, and the page's magic is spent until Sam Calloway finishes a Long Rest. 1 of 20 Hit Points");
  const blow = (await rolls(request, at)).at(-1)!;
  expect(blow.book).toMatchObject({ type: "damage", personId: at.sarah, page: { by: at.sam, who: "Sam Calloway" } });

  // It is spent for everyone on the page, and her name can be erased.
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses(page).locator('[data-counted="gift-of-the-protectors"] b')).toHaveText(/^0 of 1/);
  await uses(page).locator('[data-action="page-erase"] .use-name').click();
  await expect(uses(page).locator("[data-use-choice] option")).toHaveText(["Sarah"]);
  await uses(page).locator("[data-use-go]").click();
  await expect(bookLines(page).last()).toContainText("Sam Calloway touches Sarah's name in their Book of Shadows, and it is gone from the page.");

  // The next blow finds nothing between her and the floor.
  await json(await hurt(5));
  await afresh(page);
  await expect(bookLines(page).last()).toContainText("Sarah falls: unconscious and dying.");
});

test("Lifedrinker is two ticks beside the pact weapon: a die of damage in the type chosen, and a Hit Point Die that heals on the same line", async ({ page, request }) => {
  const at = await begin(page, request);
  await fight(page);

  await button(page, "Attack").click();
  const drink = tick(page, "Lifedrinker");
  const die = tick(page, "Lifedrinker: spend a Hit Point Die");
  // The damage costs nothing and is ticked already; the Hit Point Die is theirs to spend.
  await expect(drink).toHaveAttribute("aria-pressed", "true");
  await expect(die).toHaveAttribute("aria-pressed", "false");
  await expect(die).toHaveAttribute("title", /9 left\.$/);
  await die.click();
  await screen(page).getByLabel("Lifedrinker: the damage").selectOption("Psychic");
  await card(page, "Ogre").click();
  const blows = screen(page).locator("[data-attack]");
  await expect(blows.last()).toContainText("Sam Calloway hits Ogre with Longsword", { timeout: 15_000 });

  // 1d8 + 3 Slashing and 1d6 Psychic, and one d8 Hit Point Die with Constitution 14: 3 + 2 Hit Points back.
  const first = (await rolls(request, at)).at(-1)!;
  expect(first.attack!.damage.map((d) => `${d.total} ${d.kind}`)).toEqual(["6 Slashing", "3 Psychic"]);
  expect(first.attack!.extras).toEqual(["lifedrinker", "lifedrinker-heal"]);
  expect(first.attack!.because).toContain("Lifedrinker: a Hit Point Die is spent. 1d8: 3 + 2 = 5 Hit Points regained. 8 of 9 Hit Point Dice left.");
  expect(first.use).toMatchObject({ personId: at.sam, action: "lifedrinker", hitDice: 1, dice: [3], sides: 8, plus: 2, total: 5 });
  await expect(card(page, "Sam Calloway")).toContainText("45");

  // Thirsting Blade's second attack of the turn: what this turn has had is pressed no more. Asked for again, the app leaves both out.
  await button(page, "Attack").click();
  await expect(die).toHaveAttribute("title", /8 left\.$/);
  await expect(drink).toHaveAttribute("aria-pressed", "false");
  await drink.click();
  await die.click();
  await card(page, "Ogre").click();
  await expect(blows).toHaveCount(2, { timeout: 15_000 });
  const second = (await rolls(request, at)).at(-1)!;
  expect(second.attack!.damage.map((d) => d.kind)).toEqual(["Slashing"]);
  expect(second.attack!.because).toContain("Lifedrinker was left out: it is once a turn, and this turn has had it.");
  expect(second.use).toBeUndefined();
  await expect(card(page, "Sam Calloway")).toContainText("45");
});

test("on a phone Lifedrinker's ticks are pressed with a thumb, and nothing runs off the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await fight(page);
  await button(page, "Attack").tap();
  const die = tick(page, "Lifedrinker: spend a Hit Point Die");
  for (const part of [tick(page, "Lifedrinker"), die]) {
    await part.scrollIntoViewIfNeeded();
    expect((await part.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await die.tap();
  await expect(die).toHaveAttribute("aria-pressed", "true");
  const kind = screen(page).getByLabel("Lifedrinker: the damage");
  await kind.selectOption("Radiant");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await card(page, "Ogre").tap();
  await expect(screen(page).locator("[data-attack]").last()).toContainText("Sam Calloway hits Ogre with Longsword", { timeout: 15_000 });
  const blow = (await rolls(request, at)).at(-1)!;
  expect(blow.attack!.damage.map((d) => d.kind)).toEqual(["Slashing", "Radiant"]);
  expect(blow.use).toMatchObject({ action: "lifedrinker", hitDice: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

test("the Attack screen over the story says how many Hit Point Dice Lifedrinker has to spend", async ({ page, request }) => {
  await begin(page, request);
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  await expect(page.getByRole("form", { name: "Attack" }).locator("[data-attack-extras]")).toContainText("9 left.");
});

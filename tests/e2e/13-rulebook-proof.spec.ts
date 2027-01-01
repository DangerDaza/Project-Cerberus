import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { composer, finished, json, openElse, openStory, told } from "./helpers.ts";

// What a class keeps off someone (docs/rulebook.md R94). A raging Berserker is refused the Frightened card on the
// page "Who is here", with the reason. A Monk of level 10 ends Charmed, Frightened or Poisoned on themself: under
// Features, where they choose which, and by itself as their turn ends on the fight's screen.
//
// The test server's d20 always comes up 12 and every other die 3.

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 14, cha: 10 };
const vitals = { hpMax: 60, ac: 14, speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: true };
const fists = { name: "Unarmed Strike", reach: "melee", span: "reach 5 ft.", bonus: 6, damage: [{ count: 1, sides: 8, plus: 3, kind: "Bludgeoning" }], rider: "" };
const of = (cls: string, level: number, initiative: number) => ({
  remade: true,
  scores: SCORES,
  proficiency: 4,
  vitals: { ...vitals, initiative },
  attacks: [fists],
  character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: true } },
});
const POISONED = { name: "Poisoned", rank: "body", must: "", cant: "Do anything that takes effort as well as they usually would", endsWhen: "The poison runs its course or is cured", changes: "", cause: "", target: "", how: "", strength: 2, seen: "open" };

const screen = (page: Page) => page.locator("[data-fight-screen]");
const uses = (page: Page) => page.getByRole("group", { name: "Class features" });
const bookLines = (page: Page) => page.locator(".book-line");
const castRow = (page: Page, name: string) => page.locator(".cast-item", { hasText: name });
const chips = (page: Page, name: string) => castRow(page, name).locator(".condition:not(.condition-add)");

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

/** A story played the Full way, with one of the two of a class and level. */
async function begin(page: Page, request: APIRequestContext, who: "sam" | "sarah", cls: string, level: number): Promise<At> {
  const made = await openStory(page, request);
  const state = await json<PlayState>(await request.get(`/api/worlds/${made.worldId}/stories/${made.storyId}`));
  const at = { ...made, sam: state.story.playerId, sarah: state.people.find((p) => p.name === "Sarah")!.id };
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${made.worldId}/people/${at[who]}/sheet`, { data: of(cls, level, 9) }));
  return at;
}

/** The story read afresh, so that whichever screen was open is closed. */
async function afresh(page: Page): Promise<void> {
  await page.reload();
  await finished(page);
}

const poison = (request: APIRequestContext, at: At, who: number) => request.post(`/api/worlds/${at.worldId}/people/${who}/conditions`, { data: { ...POISONED, storyId: at.storyId } });

async function rolls(request: APIRequestContext, at: At): Promise<DiceRoll[]> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  return state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
}

test("a raging Berserker is refused the Frightened card by hand, with the reason, and is given it once the Rage is over", async ({ page, request }) => {
  const at = await begin(page, request, "sarah", "barbarian", 6);
  const use = (action: string) => request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/use`, { data: { personId: at.sarah, action } });
  await json(await use("rage"));
  await afresh(page);
  await expect(bookLines(page).last()).toContainText("Sarah enters a Rage.");

  await openElse(page, "Who is here");
  const give = async (): Promise<void> => {
    await castRow(page, "Sarah").hover();
    await castRow(page, "Sarah").getByRole("button", { name: "Give Sarah a tag or condition" }).click();
    const dialog = page.getByRole("dialog", { name: "Give Sarah a tag or condition" });
    await told(dialog, "Tag or condition", "book:Frightened").check();
    await dialog.getByRole("button", { name: "Give it" }).click();
  };
  await give();
  // The card is not given: the form stays as it was filled in and says why, above its buttons.
  const dialog = page.getByRole("dialog", { name: "Give Sarah a tag or condition" });
  await expect(dialog.getByRole("alert")).toHaveText("Sarah cannot be Frightened while they rage: Mindless Rage.");
  await expect(dialog.getByRole("alert")).toBeInViewport();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(chips(page, "Sarah")).toHaveCount(0);

  // The Rage over, the same card is given.
  await json(await use("rage-end"));
  await page.reload();
  await give();
  await expect(page.getByRole("dialog", { name: "Give Sarah a tag or condition" })).toBeHidden();
  await expect(chips(page, "Sarah")).toHaveText(["Frightened"]);
});

test("a Monk of level 10 chooses what their will ends under Features, and the app ends one by itself as their turn ends in a fight", async ({ page, request }) => {
  const at = await begin(page, request, "sam", "monk", 10);
  await json(await poison(request, at, at.sam));
  await afresh(page);

  // Outside a fight it is under Features, with what there is to end.
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await uses(page).locator('[data-action="self-restoration"] .use-name').click();
  await expect(uses(page).locator("[data-use-says]")).toHaveText("As their turn ends: one of Charmed, Frightened or Poisoned ends on them. In a fight the app does it by itself as the turn is ended, in that order. Used here before then, the choice is theirs.");
  await expect(uses(page).locator("[data-use-choice] option")).toHaveText(["Poisoned"]);
  await uses(page).locator("[data-use-go]").click();
  await expect(bookLines(page).last()).toContainText("Sam Calloway gathers their will and drives the poison out of their blood (Self-Restoration).");
  await expect(bookLines(page).last()).toContainText("The Poisoned card is taken off Sam Calloway.");

  // Poisoned again, and into a fight: the end of their own turn ends it without being asked.
  await json(await poison(request, at, at.sam));
  await afresh(page);
  await composer(page).fill("I step into the yard. This comes to blows: against Ogre; for a fight in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-fight-turn]")).toHaveText("Your turn");
  await screen(page).locator("[data-end-turn]").click();
  await expect(screen(page).locator(".book-line").filter({ hasText: "Self-Restoration" })).toContainText("Sam Calloway gathers their will and drives the poison out of their blood (Self-Restoration).", { timeout: 15_000 });
  const willed = (await rolls(request, at)).filter((r) => r.use?.action === "self-restoration");
  expect(willed).toHaveLength(2);
  expect(willed[1]!.lifts).toEqual([{ personId: at.sam, what: "poisoned" }]);
});

test("on a phone a Monk's Self-Restoration is pressed with a thumb, and nothing runs off the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request, "sam", "monk", 10);
  await json(await poison(request, at, at.sam));
  await afresh(page);
  await page.getByRole("button", { name: "Features", exact: true }).tap();
  const name = uses(page).locator('[data-action="self-restoration"] .use-name');
  await name.scrollIntoViewIfNeeded();
  expect((await name.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await name.tap();
  const choice = uses(page).locator("[data-use-choice]");
  await expect(choice.locator("option")).toHaveText(["Poisoned"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await uses(page).locator("[data-use-go]").tap();
  await expect(bookLines(page).last()).toContainText("Sam Calloway gathers their will and drives the poison out of their blood (Self-Restoration).");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

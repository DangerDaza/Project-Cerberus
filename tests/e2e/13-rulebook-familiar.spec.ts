import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import { choose, closeOver, composer, finished, json, openStory } from "./helpers.ts";

// A familiar is played by the app (docs/rulebook.md R91): Find Familiar asks which form it takes at its casting, the
// familiar is someone of the scene with that form's numbers, comes into a fight with whoever it serves and makes no
// attack there, and a Druid's Wild Companion calls one from under Features.
//
// The test server's d20 always comes up 12 and every other die 3.

const FAMILIAR = "Sam Calloway's familiar";
const SCORES = { str: 10, dex: 14, con: 14, int: 16, wis: 16, cha: 10 };
const vitals = { hpMax: 40, ac: 13, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: false };
const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };

const cast = (page: Page) => page.getByRole("form", { name: "Cast" });
const press = (page: Page, word: string) => page.getByRole("button", { name: word, exact: true }).click();
const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);

/** A story played the Full way, with Sam's sheet as given. */
async function story(page: Page, request: APIRequestContext, sheet: Record<string, unknown>): Promise<{ worldId: string; storyId: number }> {
  const made = await openStory(page, request);
  const state = await json<PlayState>(await request.get(`/api/worlds/${made.worldId}/stories/${made.storyId}`));
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${made.worldId}/people/${state.story.playerId}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [fists], ...sheet } }));
  const sarah = state.people.find((p) => p.name === "Sarah")!.id;
  await json(await request.put(`/api/worlds/${made.worldId}/people/${sarah}/sheet`, { data: { vitals: { ...vitals, initiative: 5 }, attacks: [fists] } }));
  await page.reload();
  await finished(page);
  return made;
}

/** Who the app has in the scene, by name. */
async function inScene(request: APIRequestContext, at: { worldId: string; storyId: number }): Promise<string[]> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  return (state.rulebook?.standing ?? []).map((s) => s.name);
}

const WIZARD = { casting: { ability: "int", level: 1, slots: [2], spells: [{ name: "Fire Bolt" }, { name: "Find Familiar" }] } };
const DRUID = {
  remade: true,
  casting: { ability: "wis", level: 2, slots: [3], spells: [{ name: "Druidcraft" }, { name: "Cure Wounds" }] },
  character: { cls: "class:druid", level: 2, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks: {}, cantrips: ["Druidcraft"], spells: ["Cure Wounds"] } },
};

test("Find Familiar asks its form, the familiar is in the scene, and in a fight it comes with its caster and makes no attack", async ({ page, request }) => {
  const at = await story(page, request, WIZARD);
  await press(page, "Cast");
  await choose(cast(page), "Which spell", "Find Familiar");

  // The form is asked where a spell asks any choice it has: the eleven the spell names first, in its order.
  const form = cast(page).locator("[data-cast-choice]");
  await expect(form).toBeVisible();
  await expect(form.locator("option")).toHaveCount(25);
  expect((await form.locator("option").allTextContents()).slice(0, 12)).toEqual(["Choose one", "Bat", "Cat", "Frog", "Hawk", "Lizard", "Octopus", "Owl", "Rat", "Raven", "Spider", "Weasel"]);
  // A form only a Warlock with Pact of the Chain can choose is not offered.
  await expect(form.locator("option", { hasText: "Imp" })).toHaveCount(0);
  // No form, no casting.
  await expect(page.getByRole("button", { name: "Cast it", exact: true })).toBeDisabled();
  await form.selectOption("Owl");
  await press(page, "Cast it");
  await expect(page.locator("[data-cast]").last()).toContainText("A spirit answers Sam Calloway and takes the form of an owl: Sam Calloway's familiar.");
  expect(await inScene(request, at)).toContain(FAMILIAR);

  // It is nobody the Attack screen has attack, and somebody that can be attacked.
  await press(page, "Attack");
  const attack = page.getByRole("form", { name: "Attack" });
  await expect(attack.getByRole("group", { name: "Who attacks" }).locator("button")).toHaveText(["Sam Calloway", "Sarah"]);
  await expect(attack.getByRole("group", { name: "Whom" }).locator("button", { hasText: FAMILIAR })).toBeVisible();
  await closeOver(page);

  // It comes into a fight with whoever it serves, though the fight's call did not name it.
  await composer(page).fill("I step into the yard. This comes to blows: against Ogre; beside Sarah; for a fight in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(card(page, FAMILIAR)).toBeVisible();
  await expect(card(page, FAMILIAR)).toContainText(/unhurt/i);
  await expect(page.locator("[data-fight-turn]")).toHaveText("Your turn");
  // On its own turn there is no attack to press, and left to itself it makes none.
  const button = (name: string) => screen(page).getByRole("button", { name, exact: true });
  await button("End turn").click();
  await expect(page.locator("[data-fight-turn]")).toHaveText("Sarah's turn");
  await button("End turn").click();
  await expect(page.locator("[data-fight-turn]")).toHaveText("Sam Calloway's familiar's turn");
  await expect(screen(page)).toContainText("A familiar makes no attack. Let them decide, or end the turn.");
  await expect(button("Attack")).toBeDisabled();
  await button("Let them decide").click();
  await expect(screen(page)).toContainText("Sam Calloway's familiar makes no attack: a familiar can't.", { timeout: 15_000 });
});

test("on a phone a Druid calls a Wild Companion from under Features, and nothing runs off the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await story(page, request, DRUID);
  await page.getByRole("button", { name: "Features", exact: true }).tap();
  const companion = page.locator('[data-action="wild-companion"]');
  await companion.locator(".use-name").tap();
  await expect(companion.locator("[data-use-says]")).toContainText("The familiar is Fey, and is gone after a Long Rest.");
  // The other way to pay for it has a button of its own.
  await expect(page.locator('[data-action="wild-companion-slot"]')).toContainText("Wild Companion, for a spell slot");
  // Its long button stands under the words at the foot, which stay readable and leave the phone its screen.
  await page.locator('[data-action="wild-companion-slot"] .use-name').tap();
  const foot = page.getByRole("dialog").locator(".roll-now");
  await expect(foot).toContainText("Wild Companion, for a spell slot");
  expect((await foot.boundingBox())!.height).toBeLessThan(230);
  await companion.locator(".use-name").tap();
  await companion.locator("[data-use-choice]").selectOption({ label: "Cat" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Over the story the button that uses it is at the foot of the screen, and the screen is gone once it is pressed.
  await page.getByRole("group", { name: "Class features" }).locator("[data-use-go]").tap();
  await expect(page.getByText("A spirit answers Sam Calloway and takes the form of a cat: Sam Calloway's familiar.").first()).toBeVisible();
  expect(await inScene(request, at)).toContain(FAMILIAR);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

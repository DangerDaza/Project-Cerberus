import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { choose, composer, finished, json, openStory, offMap } from "./helpers.ts";

// The rule book: what a spell leaves on whom it takes hold of is kept and
// ended by the app while a fight is on (docs/rulebook.md R64). Hold Person and
// Bless on the fight's own screen, at a desk and on a phone, and the cast form
// on the story's page saying what will be kept.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });

const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };

const HOLDS = "On a failed saving throw: The target is Paralyzed for a minute, while Hold Person is held, with a saving throw to end it as each of their turns ends.";

/** Sam casts with Wisdom 16 and a proficiency bonus of 3: saving throws against 14. Sam acts first, Sarah second. */
async function ready(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: {
        scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 },
        proficiency: 3,
        vitals: { ...vitals, hpMax: 60, ac: 18, initiative: 9 },
        casting: { ability: "wis", level: 5, slots: [4, 3, 2], spells: ["Bless", "Hold Person"].map((name) => ({ name })) },
      },
    }),
  );
  await json(await request.put(`/api/worlds/${at.worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 40, ac: 18, initiative: 8 }, attacks: [longsword] } }));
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

/** The whole of it, pressed with a mouse or a thumb. */
async function holds(page: Page, press: (at: ReturnType<Page["locator"]>) => Promise<void>): Promise<void> {
  await blows(page, "against Bandit; beside Sarah; for a brawl in the yard");
  await expect(turn(page)).toHaveText("Your turn");

  // The spell says what the app will keep of it, and it is for one creature: a second press moves it.
  await press(button(page, "Cast"));
  await press(spell(page, "Hold Person"));
  await expect(screen(page).locator("[data-cast-keeps]")).toHaveText(HOLDS);
  await expect(screen(page)).toContainText("Press the one it is for, then cast it.");
  await expect(button(page, "Cast Hold Person")).toBeDisabled();
  await press(card(page, "Sarah"));
  await press(card(page, "Bandit"));
  await expect(card(page, "Sarah")).toHaveAttribute("aria-pressed", "false");
  await expect(card(page, "Bandit")).toHaveAttribute("aria-pressed", "true");

  // The bandit's Wisdom saving throw is a 12 against 14.
  await press(button(page, "Cast Hold Person"));
  const cast = screen(page).locator("[data-cast]").last();
  await expect(cast.locator(".told-each li")).toHaveText(["Bandit: fails the save, now paralyzed."]);
  await expect(card(page, "Bandit")).toContainText("paralyzed");
  await press(cast.getByRole("button", { name: "Dice" }));
  await expect(cast.locator(".book-because")).toContainText("Bandit is Paralyzed for a minute, while Hold Person is held, with a saving throw to end it as each of their turns ends.");

  // Paralyzed, the bandit does nothing with its turn, and as that turn ends it makes the saving throw again: 12 once more.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn");
  await press(button(page, "End turn"));
  await expect(screen(page).getByText("Bandit cannot attack this turn.")).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 15_000 });
  await expect(screen(page).locator(".book-line").filter({ hasText: "Hold Person" }).last()).toContainText("Saving throw for Bandit, Wisdom");
  await expect(card(page, "Bandit")).toContainText("paralyzed");

  // Bless is for three at most. Cast, it takes Sam's Concentration off Hold Person, and the bandit is free.
  await press(button(page, "Cast"));
  await press(spell(page, "Bless"));
  await expect(screen(page)).toContainText("Press whom it is for, 3 at most, or nobody for the caster alone, then cast it.");
  await press(card(page, "Sarah"));
  await press(card(page, "Sam Calloway"));
  await press(button(page, "Cast Bless"));
  await expect(card(page, "Sarah")).toContainText("blessed, +1d4");
  await expect(card(page, "Sam Calloway")).toContainText("blessed, +1d4");
  await expect(card(page, "Bandit")).not.toContainText("paralyzed");

  // Sarah's attack takes the d4: 12 on the die, 5, and a 3.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn");
  await press(button(page, "Attack"));
  await press(card(page, "Bandit"));
  const blow = screen(page).locator("[data-attack]").last();
  await expect(blow).toContainText("Sarah hits Bandit with Longsword.");
  await press(blow.getByRole("button", { name: "Dice" }));
  await expect(blow).toContainText("Bless: 1d4 more on the roll, a 3.");
  await expect(blow).toContainText("total 20 against Armor Class 12");
}

test("Hold Person holds a bandit Paralyzed with its saving throw made again as each turn ends, and Bless adds its d4 to an attack", async ({ page, request }) => {
  await ready(page, request);
  await holds(page, (at) => at.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request);
  await holds(page, (at) => at.tap());
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const name of ["Sarah", "Sam Calloway"]) {
    const box = (await card(page, name).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  await context.close();
});

test("the cast form on the story's page says what a fight would keep and how many the spell is for", async ({ page, request }) => {
  await ready(page, request);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  await choose(form, "Which spell", "Hold Person");
  await expect(form.locator("[data-cast-keeps]")).toHaveText(`In a fight the app keeps what it leaves and ends it by itself. ${HOLDS}`);
  await expect(form.locator("[data-cast-most]")).toHaveText("One creature.");
  const at = form.getByRole("group", { name: "Cast at" });
  await at.getByLabel("Sarah").check();
  await expect(form.getByRole("button", { name: "Cast it" })).toBeEnabled();
  await at.getByLabel("Sam Calloway").check();
  await expect(form.locator("[data-cast-most]")).toHaveAttribute("data-over", "");
  await expect(form.getByRole("button", { name: "Cast it" })).toBeDisabled();
});

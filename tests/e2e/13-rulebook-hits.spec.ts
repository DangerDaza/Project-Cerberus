import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { closeOver, composer, finished, json, openStory, offMap } from "./helpers.ts";

// The rule book: what happens in an attack's damage without anyone saying so,
// and what a class's ticks are held to. A feat is said on the panel before the
// roll and in the dice after it; a Barbarian's Reckless Attack is a press on
// the fight's screen, and gives its Advantage both ways.
//
// The test server's d20 always comes up 12 and every other die 3.

const bookLines = (page: Page) => page.locator(".book-line");
const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const weapon = (name: string, count: number, sides: number) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count, sides, plus: 3, kind: "Slashing" }], rider: "" });

/** Sam is of a class, with these attacks; Sarah has Hit Points to spare. */
async function ready(page: Page, request: APIRequestContext, character: Record<string, unknown>, attacks: unknown[]): Promise<{ worldId: string; storyId: number }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 60, ac: 13, initiative: 9 }, attacks, character: { species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false }, ...character } },
    }),
  );
  await json(await request.put(`/api/worlds/${at.worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 60, ac: 13, initiative: 8 }, attacks: [weapon("Longsword", 1, 8)] } }));
  await page.reload();
  await finished(page);
  return at;
}

const soldier = { cls: "class:fighter", level: 1, background: "background:soldier", choices: { method: "own", scores: SCORES, subclass: false, picks: { style: ["great-weapon-fighting"] } } };
const GREAT = "Great Weapon Fighting: a 1 or a 2 on the weapon's dice counts as 3.";
const SAVAGE = "Savage Attacker: once a turn the weapon's dice are rolled twice, and the better roll stands.";

test("a Soldier with Great Weapon Fighting is told what their feats will do, and the app does it", async ({ page, request }) => {
  await ready(page, request, soldier, [weapon("Greatsword", 2, 6), weapon("Longsword", 1, 8)]);
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const attack = page.getByRole("form", { name: "Attack" });
  const plan = attack.locator("[data-attack-plan]");
  await expect(plan).toContainText(GREAT);
  await expect(plan).toContainText(SAVAGE);
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  const blow = bookLines(page).last();
  await expect(blow).toHaveAttribute("data-attack", "hit");
  // Twice 2d6 (a 3 each) + 3: nothing fell under 3, so Great Weapon Fighting has nothing to say.
  await expect(blow).toContainText("Savage Attacker: the weapon's dice were rolled twice, for 9 and for 9, and they came to the same.");
  await expect(blow).not.toContainText("Great Weapon Fighting");
  await expect(blow.locator(".book-numbers")).toContainText("9 damage.");
});

async function blows(page: Page, call: string): Promise<void> {
  await composer(page).fill(`I step into the yard. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
}

test("a Barbarian presses Reckless Attack on the fight's screen: Advantage for them, and for whoever strikes at them", async ({ page, request }) => {
  await ready(page, request, { cls: "class:barbarian", level: 2 }, [weapon("Greataxe", 1, 12)]);
  await blows(page, "against Goblin Warrior; for a brawl in the yard");
  await button(page, "Attack").click();
  const reckless = screen(page).getByRole("button", { name: /^Reckless Attack/ });
  await expect(reckless).toHaveAttribute("aria-pressed", "false");
  await reckless.click();
  await expect(reckless).toHaveAttribute("aria-pressed", "true");
  await card(page, "Goblin Warrior").click();
  const mine = screen(page).locator("[data-attack]").filter({ hasText: "Sam Calloway" }).last();
  await expect(mine).toContainText("Reckless Attack: Advantage on an attack made with Strength.");
  // The goblin's answer is easier for it, and says why.
  await button(page, "End turn").click();
  await expect(screen(page).locator("[data-attack]").filter({ hasText: "Reckless Attack: attack rolls against Sam Calloway have Advantage until their next turn begins." })).toHaveCount(1, { timeout: 15_000 });
});

for (const [name, size] of [["a desk", { width: 1280, height: 800 }], ["a phone", { width: 390, height: 844 }]] as const) {
  test(`a Rogue's Sneak Attack goes by itself when the book lets it, and the line says when it did not, on ${name}`, async ({ page, request }) => {
    await page.setViewportSize(size);
    const light = (weaponName: string, sides: number) => ({ ...weapon(weaponName, 1, sides), damage: [{ count: 1, sides, plus: 2, kind: "Piercing" }] });
    const at = await ready(page, request, { cls: "class:rogue", level: 1 }, [light("Shortsword", 6), light("Dagger", 4)]);
    const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
    const walter = world.people.find((p) => p.name === "Walter Brask")!.id;
    await json(await request.put(`/api/worlds/${at.worldId}/people/${walter}/sheet`, { data: { vitals: { ...vitals, hpMax: 90, ac: 13, initiative: 1 }, attacks: [weapon("Fists", 1, 4)] } }));
    await page.reload();
    await finished(page);
    await blows(page, "against Walter Brask; for a brawl in the yard");
    const sneak = screen(page).getByRole("button", { name: /^Sneak Attack/ });
    const mine = screen(page).locator("[data-attack]").filter({ hasText: "Sam Calloway" }).last();

    // Nobody stands beside Walter, and nothing gives Advantage: ticked or not, there is none.
    await button(page, "Attack").click();
    await expect(sneak).toHaveAttribute("aria-pressed", "true");
    await expect(sneak).toContainText("Advantage, or an ally beside them");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await card(page, "Walter Brask").click();
    await expect(mine).toContainText("Sneak Attack was left out: the attack has no Advantage, and no ally who can act is within 5 feet of Walter Brask.");
    await button(page, "End turn").click();
    await expect(screen(page).locator(".fight-log")).toContainText("Round 2", { timeout: 15_000 });

    // The Shortsword's Vex gives the next attack Advantage, so it goes with this one and nobody has to ask.
    await button(page, "Attack").click();
    await expect(sneak).toHaveAttribute("aria-pressed", "true");
    await card(page, "Walter Brask").click();
    await expect(mine).toContainText("Sneak Attack: 1d6 more.");
    // The turn has had it: the second blade starts without.
    await button(page, "Attack").click();
    await expect(sneak).toHaveAttribute("aria-pressed", "false");
  });
}

test("on a phone the feats' lines fit the panel, and the Reckless Attack press is big enough for a thumb", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request, { ...soldier, cls: "class:barbarian", level: 2 }, [weapon("Greataxe", 1, 12)]);
  await page.getByRole("button", { name: "Attack", exact: true }).tap();
  const attack = page.getByRole("form", { name: "Attack" });
  await expect(attack.locator("[data-attack-plan]")).toContainText(SAVAGE);
  await expect(attack.locator('[data-attack-extra="reckless-attack"]')).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await closeOver(page);
  await blows(page, "against Goblin Warrior; for a brawl in the yard");
  await button(page, "Attack").tap();
  const reckless = screen(page).getByRole("button", { name: /^Reckless Attack/ });
  expect((await reckless.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await reckless.tap();
  await card(page, "Goblin Warrior").tap();
  await expect(screen(page).locator("[data-attack]").filter({ hasText: "Sam Calloway" }).last()).toContainText("Reckless Attack: Advantage on an attack made with Strength.");
  await context.close();
});

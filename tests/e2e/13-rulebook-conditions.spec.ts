import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, offMap } from "./helpers.ts";

// The rule book: what a feature leaves on its target in a fight is kept and
// ended by the app (docs/rulebook.md R62). A Monk's Stunning Strike, on the
// fight's own screen, at a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const uses = (page: Page) => page.getByRole("group", { name: "Class features" });

const SCORES = { str: 10, dex: 16, con: 12, int: 10, wis: 16, cha: 10 };
const vitals = { speed: 40, resist: [], immune: [], vulnerable: [], deathSaves: false };
const fists = { name: "Unarmed Strike", reach: "melee", span: "reach 5 ft.", bonus: 6, damage: [{ count: 1, sides: 8, plus: 3, kind: "Bludgeoning" }], rider: "" };

const NO_HIT = "It follows a hit with a Monk weapon or an Unarmed Strike, and they have landed none this turn.";
const USED = "Once a turn, and it is used this turn.";

/** Sam is a Monk of level 5, with fists that hit and Hit Points to spare. */
async function ready(page: Page, request: APIRequestContext): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, {
      data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 90, ac: 16, initiative: 9 }, attacks: [fists], character: { cls: "class:monk", level: 5, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false } } },
    }),
  );
  await page.reload();
  await finished(page);
}

async function blows(page: Page, call: string): Promise<void> {
  await composer(page).fill(`I step into the yard. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
}

/** The whole of it, pressed with a mouse or a thumb. */
async function stuns(page: Page, press: (at: ReturnType<Page["locator"]>) => Promise<void>): Promise<void> {
  await blows(page, "against Goblin Warrior; for a brawl in the yard");

  // Before a hit there is nothing for it to follow.
  await press(button(page, "Features"));
  const strike = uses(page).locator('[data-action="stunning-strike"]');
  await expect(strike).toHaveAttribute("data-blocked", "");
  await expect(strike).toContainText(NO_HIT);
  await press(uses(page).getByRole("button", { name: "Close" }).first());

  // A 12 on the die and 6 is 18 against the goblin's 15: a hit, for 3 + 3.
  await press(button(page, "Attack"));
  await press(card(page, "Goblin Warrior"));
  await expect(screen(page).locator('[data-attack="hit"]').filter({ hasText: "Sam Calloway" })).toHaveCount(1);

  // The goblin's Constitution saving throw is a 12 against 8 + 3 + 3.
  await press(button(page, "Features"));
  await expect(strike).not.toHaveAttribute("data-blocked", "");
  await press(strike.locator(".use-name"));
  // The form starts on the one who was just hit: nobody is chosen by hand.
  await expect(uses(page).locator("[data-use-target] option:checked")).toHaveText("Goblin Warrior");
  await press(uses(page).locator("[data-use-go]"));
  await expect(card(page, "Goblin Warrior")).toContainText("stunned");
  // Once a turn.
  await expect(strike).toHaveAttribute("data-blocked", "");
  await expect(strike).toContainText(USED);
  await press(uses(page).getByRole("button", { name: "Close" }).first());
  const line = screen(page).locator(".book-line").filter({ hasText: "Stunning Strike" }).last();
  await expect(line).toContainText("Goblin Warrior is Stunned until the start of Sam Calloway's next turn.");

  // Stunned, the goblin does nothing with its turn; and as Sam's turn begins it is over.
  await press(button(page, "End turn"));
  await expect(screen(page).getByText("Goblin Warrior cannot attack this turn.")).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 15_000 });
  await expect(card(page, "Goblin Warrior")).not.toContainText("stunned");
}

test("a Monk's Stunning Strike follows a hit, leaves the goblin Stunned on its card, and ends as the Monk's turn comes round", async ({ page, request }) => {
  await ready(page, request);
  await stuns(page, (at) => at.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request);
  await stuns(page, (at) => at.tap());
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const given = card(page, "Goblin Warrior");
  const box = (await given.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await context.close();
});

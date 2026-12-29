import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: what a feature takes of a turn, and when it can be used at all, are held for every one of them
// (docs/rulebook.md R149). A Rogue's Uncanny Dodge is not there to press on their own turn, and is the moment they are hit.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);

async function ready(page: Page, request: APIRequestContext): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  const scores = { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, {
      data: {
        scores,
        proficiency: 3,
        vitals: { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 30, ac: 12, initiative: 9 },
        character: { cls: "class:rogue", level: 5, background: null, species: null, choices: null },
      },
    }),
  );
  await page.reload();
  await finished(page);
}

async function dodges(page: Page, press: (at: ReturnType<Page["locator"]>) => Promise<void>): Promise<void> {
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(page.locator("[data-fight-turn]")).toHaveText("Your turn", { timeout: 15_000 });
  await press(button(page, "Features"));
  const dodge = screen(page).locator('[data-action="uncanny-dodge"]');
  await expect(dodge).toHaveAttribute("data-blocked", "");
  await expect(dodge).toContainText("It is a Reaction to a hit, and nothing has just hit them.");
  // What takes their Bonus Action is there.
  await expect(screen(page).locator('[data-action="steady-aim"]')).not.toHaveAttribute("data-blocked", "");
  await press(button(page, "Features"));

  await press(button(page, "End turn"));
  const answer = screen(page).locator('[data-answer="uncanny-dodge"]');
  await expect(answer).toBeVisible({ timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toContainText("26 of 30");
  await press(answer);
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toContainText("28 of 30");
}

test("Uncanny Dodge says why it cannot be used on their own turn, and is offered the moment a hit lands", async ({ page, request }) => {
  await ready(page, request);
  await dodges(page, (at) => at.click());
});

test("on a phone it is the same, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request);
  await dodges(page, (at) => at.tap());
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

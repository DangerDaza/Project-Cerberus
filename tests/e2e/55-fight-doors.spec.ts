import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// A fight on a map is gone into through its doors (docs/rulebook.md R223): once, never in the way, and not at all
// where less motion is asked for.

const doors = (page: Page) => page.locator(".fight-doors");
const turn = (page: Page) => page.locator("[data-fight-turn]");

async function fightCalled(page: Page, request: APIRequestContext): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  // The goblin acts first, so that the fight would begin by itself.
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { vitals: { hpMax: 24, ac: 15, initiative: -9, speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false } } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the yard. This comes to blows: against Goblin Warrior.");
  await composer(page).press("Enter");
}

test("a fight on a map opens with its doors, nobody acts behind them, and they come once", async ({ page, request }) => {
  await fightCalled(page, request);
  await expect(doors(page)).toHaveAttribute("data-drawn", "true", { timeout: 15_000 });
  // The fight is there already, for whoever reads the screen another way.
  await expect(page.locator("[data-fight-map]")).toBeVisible();
  await expect(doors(page)).toHaveAttribute("aria-hidden", "true");
  await expect(turn(page)).toHaveText("Goblin Warrior's turn");
  await expect(doors(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });

  // Gone back to, and opened afresh, it is simply there.
  await page.goBack();
  await expect(page.locator("[data-fight-screen]")).toHaveCount(0);
  await page.goForward();
  await expect(page.locator("[data-fight-map]")).toBeVisible();
  await expect(doors(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("[data-fight-map]")).toBeVisible();
  await expect(doors(page)).toHaveCount(0);
});

test("two presses are enough of the doors, and the key does nothing else", async ({ page, request }) => {
  await fightCalled(page, request);
  await expect(doors(page)).toHaveAttribute("data-drawn", "true", { timeout: 15_000 });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(doors(page)).toHaveCount(0, { timeout: 1_000 });
  await expect(page).toHaveURL(/\/fight$/);
});

test("less motion asked for: no doors", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector(".fight-doors")) document.documentElement.dataset.doorsSeen = "yes";
    }).observe(document, { childList: true, subtree: true });
  });
  await fightCalled(page, request);
  await expect(page.locator("[data-fight-map]")).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  expect(await page.evaluate(() => document.documentElement.dataset.doorsSeen)).toBeUndefined();
});
